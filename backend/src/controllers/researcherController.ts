import { Response } from 'express';
import { Types } from 'mongoose';
import { AuthedRequest } from '../middlewares/authMiddleware';
import { Catalog } from '../models/Catalog';
import { AstronomyObject } from '../models/AstronomyObject';
import { Annotation } from '../models/Annotation';
import { ReviewEvent } from '../models/ReviewEvent';
import { openingAngleDeg } from '../utils/geometry';
import { recomputeAggregate } from '../services/aggregateService';

const BATCH_SIZE = 18;

export async function dashboard(req: AuthedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  // Show only catalogs the user is assigned to review.
  const catalogs = await Catalog.find({ reviewerIds: userId }).populate('baseTypeId').lean();

  const cards = await Promise.all(
    catalogs.map(async (c) => {
      const total = await AstronomyObject.countDocuments({ catalogId: c._id });
      const reviewed = await Annotation.countDocuments({ catalogId: c._id, authorId: userId });
      return {
        catalogId: c._id,
        name: c.name,
        type: c.baseTypeId,
        kind: c.kind,
        roundNumber: c.roundNumber,
        total,
        reviewed,
        remaining: Math.max(total - reviewed, 0)
      };
    })
  );
  res.json(cards);
}

export async function nextBatch(req: AuthedRequest, res: Response): Promise<void> {
  const catalog = await Catalog.findById(req.params.catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }
  const userId = req.user!._id;
  if (!catalog.reviewerIds.some((id) => String(id) === String(userId))) {
    res.status(403).json({ error: 'you are not assigned to review this catalogue' });
    return;
  }

  const reviewedDocIds = await Annotation.find({ catalogId: catalog._id, authorId: userId }).distinct('objectDocId');
  const objects = await AstronomyObject.find({ catalogId: catalog._id, _id: { $nin: reviewedDocIds } }).limit(BATCH_SIZE).lean();
  res.json({
    catalogId: catalog._id,
    roundNumber: catalog.roundNumber,
    batch: objects.map((o) => ({ id: o._id, objectId: o.objectId, csvData: o.csvData }))
  });
}

export async function saveGridSelections(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId, selections } = req.body;
  const catalog = await Catalog.findById(catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }
  const userId = req.user!._id;
  if (!catalog.reviewerIds.some((id) => String(id) === String(userId))) {
    res.status(403).json({ error: 'not assigned' });
    return;
  }

  const docs = await AstronomyObject.find({ _id: { $in: selections.map((s: { objectId: string }) => s.objectId) } }).select('_id objectId').lean();
  const csvIdByDocId = new Map(docs.map((d) => [String(d._id), d.objectId]));

  const ops = selections.map((s: { objectId: string; proposedTypeId: string }) =>
    Annotation.updateOne(
      { objectDocId: s.objectId, authorId: userId },
      {
        $set: {
          catalogId: catalog._id,
          objectId: csvIdByDocId.get(s.objectId) ?? s.objectId,
          authorRole: req.user!.role === 'Supervisor' ? 'Supervisor' : 'Researcher',
          proposedTypeId: new Types.ObjectId(s.proposedTypeId)
        }
      },
      { upsert: true }
    )
  );
  await Promise.all(ops);
  res.json({ ok: true });
}

export async function saveDrawAnnotation(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId, objectId, proposedTypeId, coordinates } = req.body;
  const catalog = await Catalog.findById(catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }
  const userId = req.user!._id;
  if (!catalog.reviewerIds.some((id) => String(id) === String(userId))) {
    res.status(403).json({ error: 'not assigned' });
    return;
  }

  const obj = await AstronomyObject.findById(objectId).select('objectId').lean();
  if (!obj) { res.status(404).json({ error: 'object not found' }); return; }

  const angle = coordinates ? openingAngleDeg(coordinates.core, coordinates.tail1 ?? null, coordinates.tail2 ?? null) : null;

  await Annotation.updateOne(
    { objectDocId: objectId, authorId: userId },
    {
      $set: {
        catalogId: catalog._id,
        objectId: obj.objectId,
        authorRole: 'Researcher',
        proposedTypeId: new Types.ObjectId(proposedTypeId),
        coordinates,
        openingAngle: angle
      }
    },
    { upsert: true }
  );
  res.json({ ok: true, openingAngle: angle });
}

interface ConfirmBatchAnnotation {
  objectDocId: string;
  proposedTypeId: string;
  coordinates: { core: { x: number; y: number } | null; tail1?: { x: number; y: number } | null; tail2?: { x: number; y: number } | null } | null;
}

export async function confirmBatch(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId, annotations } = req.body as { catalogId: string; annotations: ConfirmBatchAnnotation[] };
  const catalog = await Catalog.findById(catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }
  const userId = req.user!._id;
  if (!catalog.reviewerIds.some((id) => String(id) === String(userId))) {
    res.status(403).json({ error: 'not assigned' });
    return;
  }

  const docIds = annotations.map((a) => a.objectDocId);
  const objects = await AstronomyObject.find({ _id: { $in: docIds } }).select('_id objectId').lean();
  const csvIdByDocId = new Map(objects.map((o) => [String(o._id), o.objectId]));

  const required = catalog.reviewerIds.map((id) => String(id));

  for (const a of annotations) {
    const csvId = csvIdByDocId.get(a.objectDocId);
    if (!csvId) continue;
    const angle = a.coordinates && a.coordinates.core
      ? openingAngleDeg(a.coordinates.core, a.coordinates.tail1 ?? null, a.coordinates.tail2 ?? null)
      : null;

    await Annotation.updateOne(
      { objectDocId: a.objectDocId, authorId: userId },
      {
        $set: {
          catalogId: catalog._id,
          objectId: csvId,
          authorRole: req.user!.role === 'Supervisor' ? 'Supervisor' : 'Researcher',
          proposedTypeId: new Types.ObjectId(a.proposedTypeId),
          coordinates: a.coordinates,
          openingAngle: angle
        }
      },
      { upsert: true }
    );

    const reviewers = await Annotation.find({ objectDocId: a.objectDocId, authorRole: 'Researcher' }).distinct('authorId');
    const reviewerSet = new Set(reviewers.map((r) => String(r)));
    const reachedSupervisor = required.length > 0 && required.every((r) => reviewerSet.has(r));
    const status = reachedSupervisor ? 'SupervisorPending' : 'ResearcherPending';
    await AstronomyObject.updateOne({ _id: a.objectDocId }, { $set: { status } });
    if (reachedSupervisor) await recomputeAggregate(a.objectDocId);
  }

  await ReviewEvent.create({
    actorId: userId,
    actorRole: req.user!.role === 'Supervisor' ? 'Supervisor' : (req.user!.role === 'Admin' ? 'Admin' : 'Researcher'),
    eventType: 'researcher_batch_confirm',
    catalogId: catalog._id,
    payload: { count: annotations.length, objectDocIds: docIds }
  });

  res.json({ ok: true, count: annotations.length });
}
