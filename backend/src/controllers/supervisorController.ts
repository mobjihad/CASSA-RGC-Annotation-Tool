import { Response } from 'express';
import { Types } from 'mongoose';
import { AuthedRequest } from '../middlewares/authMiddleware';
import { Catalog } from '../models/Catalog';
import { AstronomyObject } from '../models/AstronomyObject';
import { Annotation } from '../models/Annotation';
import { ObjectType } from '../models/ObjectType';
import { ReviewEvent } from '../models/ReviewEvent';
import { User } from '../models/User';
import { exportCatalogCsv } from '../services/exportService';
import { pickDefaultFinalTypeId, recomputeAggregate } from '../services/aggregateService';
import { enrollInConfusedCard, isConfusedTypeId } from '../services/confusedService';
import { openingAngleDeg } from '../utils/geometry';

const GRID_SIZE = 18;

export async function dashboard(_req: AuthedRequest, res: Response): Promise<void> {
  const catalogs = await Catalog.find().populate('baseTypeId').lean();
  const types = await ObjectType.find().lean();
  const typeById = new Map(types.map((t) => [String(t._id), t]));

  const cards = await Promise.all(
    catalogs.map(async (c) => {
      const ready = await AstronomyObject.countDocuments({ catalogId: c._id, status: 'SupervisorPending' });
      const done = await AstronomyObject.countDocuments({ catalogId: c._id, status: 'Done' });
      const total = await AstronomyObject.countDocuments({ catalogId: c._id });
      const buckets = await AstronomyObject.aggregate<{ _id: { typeId: string }; count: number }>([
        { $match: { catalogId: c._id, status: 'Done', finalTypeId: { $ne: null } } },
        { $group: { _id: { typeId: '$finalTypeId' }, count: { $sum: 1 } } }
      ]);
      return {
        catalogId: c._id,
        name: c.name,
        type: c.baseTypeId,
        kind: c.kind,
        roundNumber: c.roundNumber,
        ready,
        done,
        total,
        bucketBreakdown: buckets
          .map((b) => {
            const t = typeById.get(String(b._id.typeId));
            return { finalTypeId: String(b._id.typeId), finalTypeName: t?.name ?? '?', count: b.count };
          })
          .sort((a, b) => b.count - a.count)
      };
    })
  );
  res.json(cards);
}

export async function gridBatch(req: AuthedRequest, res: Response): Promise<void> {
  const catalog = await Catalog.findById(req.params.catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }

  const objects = await AstronomyObject.find({ catalogId: catalog._id, status: 'SupervisorPending' }).limit(GRID_SIZE).lean();
  const types = await ObjectType.find().lean();
  const typeById = new Map(types.map((t) => [String(t._id), t]));

  const items = objects.map((o) => {
    const agg = o.aggregate ?? null;
    const breakdown = (agg?.voteBreakdown ?? []).map((v) => {
      const t = typeById.get(String(v.typeId));
      return {
        typeId: String(v.typeId),
        typeName: t?.name ?? '?',
        shortcutKey: t?.shortcutKey ?? null,
        count: v.count,
        percentage: v.percentage
      };
    });
    return {
      id: o._id,
      objectId: o.objectId,
      aggregate: agg ? { ...agg, voteBreakdown: breakdown } : null,
      defaultFinalTypeId: pickDefaultFinalTypeId(agg)
    };
  });
  res.json({
    catalogId: catalog._id,
    roundNumber: catalog.roundNumber,
    kind: catalog.kind,
    items
  });
}

export async function objectDetails(req: AuthedRequest, res: Response): Promise<void> {
  const obj = await AstronomyObject.findById(req.params.objectId).lean();
  if (!obj) { res.status(404).json({ error: 'not found' }); return; }

  const annotations = await Annotation.find({ objectDocId: obj._id }).lean();
  const userIds = [...new Set(annotations.map((a) => String(a.authorId)))];
  const users = await User.find({ _id: { $in: userIds } }).select('username colorHex role').lean();
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  const types = await ObjectType.find().lean();
  const typeById = new Map(types.map((t) => [String(t._id), t]));

  const breakdown = (obj.aggregate?.voteBreakdown ?? []).map((v) => {
    const t = typeById.get(String(v.typeId));
    return {
      typeId: String(v.typeId),
      typeName: t?.name ?? '?',
      shortcutKey: t?.shortcutKey ?? null,
      count: v.count,
      percentage: v.percentage
    };
  });

  await ReviewEvent.create({
    actorId: req.user!._id,
    actorRole: req.user!.role === 'Admin' ? 'Admin' : 'Supervisor',
    eventType: 'supervisor_open_modal',
    catalogId: obj.catalogId,
    objectDocId: obj._id,
    objectId: obj.objectId,
    payload: {}
  });

  res.json({
    id: obj._id,
    objectId: obj.objectId,
    catalogId: obj.catalogId,
    aggregate: obj.aggregate ? { ...obj.aggregate, voteBreakdown: breakdown } : null,
    finalTypeId: obj.finalTypeId,
    finalCoordinates: obj.finalCoordinates,
    supervisorComment: obj.supervisorComment,
    researchers: annotations
      .filter((a) => a.authorRole === 'Researcher')
      .map((a) => {
        const u = userMap.get(String(a.authorId));
        const t = typeById.get(String(a.proposedTypeId));
        return {
          authorId: String(a.authorId),
          username: u?.username ?? 'unknown',
          colorHex: u?.colorHex ?? '#888',
          proposedType: { id: String(a.proposedTypeId), name: t?.name ?? '?', shortcutKey: t?.shortcutKey ?? null },
          coordinates: a.coordinates,
          openingAngle: a.openingAngle
        };
      })
  });
}

interface Resolution {
  objectDocId: string;
  finalTypeId: string;
  coordinates: { core: { x: number; y: number }; tail1?: { x: number; y: number } | null; tail2?: { x: number; y: number } | null } | null;
  comment: string | null;
  usedAverage: boolean;
}

export async function gridConfirm(req: AuthedRequest, res: Response): Promise<void> {
  const { catalogId, resolutions } = req.body as { catalogId: string; resolutions: Resolution[] };
  const catalog = await Catalog.findById(catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }
  const userId = req.user!._id;

  const errors: string[] = [];
  let saved = 0;

  for (const r of resolutions) {
    const obj = await AstronomyObject.findById(r.objectDocId);
    if (!obj) { errors.push(`${r.objectDocId}: not found`); continue; }

    if (obj.aggregate?.isTie && (!r.finalTypeId || (obj.aggregate?.voteBreakdown ?? []).every((v) => String(v.typeId) !== r.finalTypeId))) {
      errors.push(`${obj.objectId}: unresolved tie`);
      continue;
    }
    if (!r.finalTypeId) { errors.push(`${obj.objectId}: no final type`); continue; }

    const coords = r.usedAverage && obj.aggregate
      ? buildCoordsFromAggregate(obj.aggregate)
      : (r.coordinates ?? null);
    const angle = coords ? openingAngleDeg(coords.core, coords.tail1 ?? null, coords.tail2 ?? null) : null;

    obj.status = 'Done';
    obj.finalTypeId = new Types.ObjectId(r.finalTypeId);
    obj.finalCoordinates = coords;
    obj.finalOpeningAngle = angle;
    obj.supervisorComment = r.comment ?? null;
    obj.supervisorUsedAverage = r.usedAverage;
    await obj.save();

    if (!r.usedAverage && r.coordinates) {
      await Annotation.updateOne(
        { objectDocId: obj._id, authorId: userId },
        {
          $set: {
            catalogId: obj.catalogId,
            objectId: obj.objectId,
            authorRole: 'Supervisor',
            proposedTypeId: new Types.ObjectId(r.finalTypeId),
            coordinates: r.coordinates,
            openingAngle: angle
          }
        },
        { upsert: true }
      );
    }

    await ReviewEvent.create({
      actorId: userId,
      actorRole: req.user!.role === 'Admin' ? 'Admin' : 'Supervisor',
      eventType: r.usedAverage ? 'supervisor_use_average' : 'supervisor_resolve',
      catalogId: obj.catalogId,
      objectDocId: obj._id,
      objectId: obj.objectId,
      payload: {
        finalTypeId: r.finalTypeId,
        comment: r.comment ?? null,
        usedAverage: r.usedAverage
      }
    });

    if (await isConfusedTypeId(r.finalTypeId)) {
      const fromCatalog = await Catalog.findById(obj.catalogId);
      if (fromCatalog) await enrollInConfusedCard(obj, fromCatalog, { id: userId, role: req.user!.role });
    }
    saved++;
  }

  await ReviewEvent.create({
    actorId: userId,
    actorRole: req.user!.role === 'Admin' ? 'Admin' : 'Supervisor',
    eventType: 'supervisor_grid_confirm',
    catalogId: catalog._id,
    payload: { saved, errors }
  });

  res.json({ ok: errors.length === 0, saved, errors });
}

function buildCoordsFromAggregate(agg: NonNullable<ReturnType<typeof unwrapAgg>>): {
  core: { x: number; y: number };
  tail1: { x: number; y: number } | null;
  tail2: { x: number; y: number } | null;
} | null {
  if (!agg.core) return null;
  const sorted = [...agg.tails];
  return {
    core: agg.core,
    tail1: sorted[0] ?? null,
    tail2: sorted[1] ?? null
  };
}
function unwrapAgg(o: { aggregate: unknown }) { return o.aggregate as { core: { x: number; y: number } | null; tails: { x: number; y: number }[] } | null; }

// Legacy single-object endpoints retained for search-by-id flows.
export async function nextObject(req: AuthedRequest, res: Response): Promise<void> {
  const catalog = await Catalog.findById(req.params.catalogId);
  if (!catalog) { res.status(404).json({ error: 'catalog not found' }); return; }
  const obj = await AstronomyObject.findOne({ catalogId: catalog._id, status: 'SupervisorPending' }).lean();
  if (!obj) { res.json({ done: true }); return; }
  res.json({ id: obj._id, objectId: obj.objectId, csvData: obj.csvData, roundNumber: catalog.roundNumber });
}

export async function annotationsForObject(req: AuthedRequest, res: Response): Promise<void> {
  await objectDetails(req, res);
}

export async function resolveObject(req: AuthedRequest, res: Response): Promise<void> {
  const { finalTypeId, coordinates } = req.body;
  const obj = await AstronomyObject.findById(req.params.objectId);
  if (!obj) { res.status(404).json({ error: 'not found' }); return; }
  if (!obj.aggregate) await recomputeAggregate(String(obj._id));

  obj.status = 'Done';
  obj.finalTypeId = new Types.ObjectId(finalTypeId);
  obj.finalCoordinates = coordinates ?? null;
  obj.finalOpeningAngle = coordinates ? openingAngleDeg(coordinates.core, coordinates.tail1 ?? null, coordinates.tail2 ?? null) : null;
  obj.supervisorUsedAverage = !coordinates;
  await obj.save();

  await ReviewEvent.create({
    actorId: req.user!._id,
    actorRole: req.user!.role === 'Admin' ? 'Admin' : 'Supervisor',
    eventType: 'supervisor_resolve',
    catalogId: obj.catalogId,
    objectDocId: obj._id,
    objectId: obj.objectId,
    payload: { finalTypeId, viaSearchById: true }
  });

  if (await isConfusedTypeId(finalTypeId)) {
    const fromCatalog = await Catalog.findById(obj.catalogId);
    if (fromCatalog) await enrollInConfusedCard(obj, fromCatalog, { id: req.user!._id, role: req.user!.role });
  }
  res.json({ ok: true });
}

export async function searchById(req: AuthedRequest, res: Response): Promise<void> {
  const id = String(req.query.id ?? '').trim();
  if (!id) { res.json([]); return; }
  const safe = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const objs = await AstronomyObject.find({ objectId: new RegExp('^' + safe, 'i') }).limit(20).lean();
  const catalogIds = [...new Set(objs.map((o) => String(o.catalogId)))];
  const catalogs = await Catalog.find({ _id: { $in: catalogIds } }).select('name roundNumber kind').lean();
  const catalogMap = new Map(catalogs.map((c) => [String(c._id), c]));
  const types = await ObjectType.find().lean();
  const typeById = new Map(types.map((t) => [String(t._id), t]));
  res.json(objs.map((o) => {
    const cat = catalogMap.get(String(o.catalogId));
    const finalT = o.finalTypeId ? typeById.get(String(o.finalTypeId)) : null;
    return {
      id: o._id,
      objectId: o.objectId,
      catalogId: o.catalogId,
      catalogName: cat?.name ?? '—',
      roundNumber: cat?.roundNumber ?? null,
      kind: cat?.kind ?? null,
      status: o.status,
      finalTypeName: finalT?.name ?? null
    };
  }));
}

export async function exportCatalog(req: AuthedRequest, res: Response): Promise<void> {
  const finalTypeName = typeof req.query.type === 'string' ? req.query.type : undefined;
  const { filename, csv } = await exportCatalogCsv(req.params.catalogId, finalTypeName);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}
