import { Response } from 'express';
import { Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import { AuthedRequest } from '../middlewares/authMiddleware';
import { User } from '../models/User';
import { ObjectType } from '../models/ObjectType';
import { Catalog } from '../models/Catalog';
import { Annotation } from '../models/Annotation';
import { ingestCatalog, spawnNextRound } from '../services/csvService';
import { applyReviewerDiff, additionsAllowed } from '../services/reviewerService';

export async function listUsers(_req: AuthedRequest, res: Response): Promise<void> {
  const users = await User.find().select('-password').lean();
  res.json(users);
}

export async function createUser(req: AuthedRequest, res: Response): Promise<void> {
  const { username, password, role, colorHex } = req.body;
  const hash = await bcrypt.hash(password, 10);
  const user = await User.create({ username, password: hash, role, colorHex });
  res.status(201).json({ id: user._id, username: user.username, role: user.role });
}

export async function deleteUser(req: AuthedRequest, res: Response): Promise<void> {
  await User.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
}

export async function setUserActive(req: AuthedRequest, res: Response): Promise<void> {
  // Retained for backward compat — no longer gates the supervisor handoff.
  const { isActive } = req.body;
  await User.updateOne({ _id: req.params.id }, { $set: { isActive } });
  res.json({ ok: true });
}

export async function viewPasswordHash(req: AuthedRequest, res: Response): Promise<void> {
  const u = await User.findById(req.params.id).select('username password');
  if (!u) { res.status(404).json({ error: 'not found' }); return; }
  res.json({ username: u.username, passwordHash: u.password });
}

export async function resetPassword(req: AuthedRequest, res: Response): Promise<void> {
  const { password } = req.body;
  const hash = await bcrypt.hash(password, 10);
  await User.updateOne({ _id: req.params.id }, { $set: { password: hash } });
  res.json({ ok: true });
}

export async function listTypes(_req: AuthedRequest, res: Response): Promise<void> {
  res.json(await ObjectType.find().lean());
}

export async function createType(req: AuthedRequest, res: Response): Promise<void> {
  try {
    const t = await ObjectType.create(req.body);
    res.status(201).json(t);
  } catch (err) {
    if (isDuplicateKey(err, 'shortcutKey')) { res.status(409).json({ error: 'Shortcut key already used by another active type' }); return; }
    if (isDuplicateKey(err, 'name')) { res.status(409).json({ error: 'Type name already exists' }); return; }
    throw err;
  }
}

export async function updateType(req: AuthedRequest, res: Response): Promise<void> {
  try {
    await ObjectType.updateOne({ _id: req.params.id }, { $set: req.body });
    res.json({ ok: true });
  } catch (err) {
    if (isDuplicateKey(err, 'shortcutKey')) { res.status(409).json({ error: 'Shortcut key already used by another active type' }); return; }
    throw err;
  }
}

function isDuplicateKey(err: unknown, field: string): boolean {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> };
  return e?.code === 11000 && !!e.keyPattern && field in e.keyPattern;
}

export async function deleteType(req: AuthedRequest, res: Response): Promise<void> {
  await ObjectType.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
}

export async function listCatalogs(_req: AuthedRequest, res: Response): Promise<void> {
  const cats = await Catalog.find().populate('baseTypeId').lean();
  // Decorate each with lockedAdditions flag.
  const out = await Promise.all(cats.map(async (c) => ({
    ...c,
    lockedAdditions: !(await additionsAllowed(c._id))
  })));
  res.json(out);
}

export async function createCatalog(req: AuthedRequest, res: Response): Promise<void> {
  const { name, csvPath, imagePath, outputPath, baseTypeId, kind, reviewerIds } = req.body as {
    name: string; csvPath: string; imagePath: string; outputPath?: string;
    baseTypeId?: string | null; kind?: 'primary' | 'unlabeled'; reviewerIds?: string[];
  };
  const k = kind ?? 'primary';
  if (k === 'primary' && !baseTypeId) { res.status(400).json({ error: 'baseTypeId required for primary catalogue' }); return; }

  const c = await Catalog.create({
    name,
    csvPath,
    imagePath,
    outputPath: outputPath ?? '',
    baseTypeId: k === 'primary' ? new Types.ObjectId(baseTypeId!) : null,
    kind: k,
    roundNumber: 1,
    parentCatalogId: null,
    reviewerIds: (reviewerIds ?? []).map((s) => new Types.ObjectId(s))
  });
  c.sourceCatalogId = c._id;
  await c.save();
  const stats = await ingestCatalog(String(c._id));
  res.status(201).json({ catalog: c, stats });
}

export async function updateCatalog(req: AuthedRequest, res: Response): Promise<void> {
  await Catalog.updateOne({ _id: req.params.id }, { $set: req.body });
  res.json({ ok: true });
}

export async function deleteCatalog(req: AuthedRequest, res: Response): Promise<void> {
  await Catalog.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
}

export async function triggerNewReview(req: AuthedRequest, res: Response): Promise<void> {
  const { reviewerIds, outputPath } = (req.body ?? {}) as { reviewerIds?: string[]; outputPath?: string };
  const result = await spawnNextRound(req.params.id, {
    reviewerIds: (reviewerIds ?? []).map((s) => new Types.ObjectId(s)),
    outputPath: outputPath ?? ''
  });
  res.json({ catalogId: result.catalogId, roundNumber: result.roundNumber });
}

export async function updateReviewers(req: AuthedRequest, res: Response): Promise<void> {
  const { add, remove } = req.body as { add: string[]; remove: string[] };
  const result = await applyReviewerDiff(
    req.params.id,
    add,
    remove,
    req.user!._id,
    req.user!.role === 'Admin' ? 'Admin' : req.user!.role === 'Supervisor' ? 'Supervisor' : 'Researcher'
  );
  if (result.rejectedAdds.length > 0) {
    res.status(200).json({ ...result, warning: 'Some additions were rejected because annotations already exist for this round.' });
    return;
  }
  res.json(result);
}

/**
 * Pool of users eligible to be reviewers on a catalog (Researchers + Admins).
 */
export async function reviewerPool(_req: AuthedRequest, res: Response): Promise<void> {
  const users = await User.find({ role: { $in: ['Researcher', 'Admin'] } }).select('username role colorHex').lean();
  res.json(users);
}

/**
 * Locked-additions report (for the PathSetup UI to disable the "add reviewer" checkboxes
 * once annotations exist).
 */
export async function catalogLockState(req: AuthedRequest, res: Response): Promise<void> {
  const annCount = await Annotation.countDocuments({ catalogId: req.params.id });
  res.json({ lockedAdditions: annCount > 0, annotationCount: annCount });
}
