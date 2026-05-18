import { Response } from 'express';
import { Types } from 'mongoose';
import { AuthedRequest } from '../middlewares/authMiddleware';
import { AstronomyObject } from '../models/AstronomyObject';
import { Annotation } from '../models/Annotation';
import { Catalog } from '../models/Catalog';
import { ObjectType } from '../models/ObjectType';
import { ReviewEvent } from '../models/ReviewEvent';
import { User } from '../models/User';

export async function overview(_req: AuthedRequest, res: Response): Promise<void> {
  const [byStatus, totalCatalogs, primaryCatalogs, confusedCatalogs, ties, mismatches, totalAnnotations, activeResearchers] = await Promise.all([
    AstronomyObject.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Catalog.countDocuments(),
    Catalog.countDocuments({ kind: 'primary' }),
    Catalog.countDocuments({ kind: 'confused' }),
    AstronomyObject.countDocuments({ 'aggregate.isTie': true }),
    AstronomyObject.countDocuments({ 'aggregate.tailCountMismatch': true }),
    Annotation.countDocuments(),
    User.countDocuments({ isActive: true, role: { $in: ['Researcher', 'Admin'] } })
  ]);

  res.json({
    byStatus: byStatus.map((r) => ({ status: r._id, count: r.count })),
    totalCatalogs,
    primaryCatalogs,
    confusedCatalogs,
    ties,
    mismatches,
    totalAnnotations,
    activeResearchers
  });
}

export async function perCard(_req: AuthedRequest, res: Response): Promise<void> {
  const catalogs = await Catalog.find().populate('baseTypeId').lean();
  const types = await ObjectType.find().lean();
  const typeById = new Map(types.map((t) => [String(t._id), t]));

  // Distinct contributing researchers per catalogue, computed in a single aggregation.
  const contributorAgg = await Annotation.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { authorRole: 'Researcher' } },
    { $group: { _id: { catalogId: '$catalogId', authorId: '$authorId' } } },
    { $group: { _id: '$_id.catalogId', count: { $sum: 1 } } }
  ]);
  const contributorsByCatalog = new Map(contributorAgg.map((r) => [String(r._id), r.count]));

  const data = await Promise.all(
    catalogs.map(async (c) => {
      const total = await AstronomyObject.countDocuments({ catalogId: c._id });
      const done = await AstronomyObject.countDocuments({ catalogId: c._id, status: 'Done' });
      const ties = await AstronomyObject.countDocuments({ catalogId: c._id, 'aggregate.isTie': true });
      const mismatches = await AstronomyObject.countDocuments({ catalogId: c._id, 'aggregate.tailCountMismatch': true });

      const finalDist = await AstronomyObject.aggregate<{ _id: string; count: number }>([
        { $match: { catalogId: c._id, status: 'Done', finalTypeId: { $ne: null } } },
        { $group: { _id: '$finalTypeId', count: { $sum: 1 } } }
      ]);

      return {
        catalogId: c._id,
        name: c.name,
        kind: c.kind,
        roundNumber: c.roundNumber,
        baseType: c.baseTypeId,
        total,
        done,
        ties,
        mismatches,
        researcherCount: contributorsByCatalog.get(String(c._id)) ?? 0,
        rosterSize: Array.isArray(c.reviewerIds) ? c.reviewerIds.length : 0,
        finalDistribution: finalDist
          .map((r) => {
            const t = typeById.get(String(r._id));
            return { typeId: String(r._id), typeName: t?.name ?? '?', count: r.count };
          })
          .sort((a, b) => b.count - a.count)
      };
    })
  );
  res.json(data);
}

export async function researchers(_req: AuthedRequest, res: Response): Promise<void> {
  const types = await ObjectType.find().lean();
  const typeById = new Map(types.map((t) => [String(t._id), t]));

  const researchers = await User.find({ role: { $in: ['Researcher', 'Admin'] } }).select('username role colorHex isActive').lean();

  const data = await Promise.all(
    researchers.map(async (u) => {
      const annotations = await Annotation.aggregate<{ _id: string; count: number }>([
        { $match: { authorId: u._id, authorRole: 'Researcher' } },
        { $group: { _id: '$proposedTypeId', count: { $sum: 1 } } }
      ]);
      const total = annotations.reduce((s, a) => s + a.count, 0);

      const annDocs = await Annotation.find({ authorId: u._id, authorRole: 'Researcher' }).select('objectDocId proposedTypeId').lean();
      const objIds = annDocs.map((a) => a.objectDocId);
      const objs = await AstronomyObject.find({ _id: { $in: objIds }, status: 'Done', finalTypeId: { $ne: null } }).select('finalTypeId').lean();
      const finalById = new Map<string, string>();
      for (const o of objs) finalById.set(String(o._id), String(o.finalTypeId));

      let agreed = 0;
      let resolved = 0;
      for (const a of annDocs) {
        const f = finalById.get(String(a.objectDocId));
        if (!f) continue;
        resolved++;
        if (String(a.proposedTypeId) === f) agreed++;
      }

      return {
        userId: u._id,
        username: u.username,
        role: u.role,
        colorHex: u.colorHex,
        isActive: u.isActive,
        totalAnnotations: total,
        resolvedSeen: resolved,
        agreedWithFinal: agreed,
        agreementRate: resolved > 0 ? (agreed / resolved) * 100 : null,
        typeDistribution: annotations
          .map((a) => {
            const t = typeById.get(String(a._id));
            return { typeId: String(a._id), typeName: t?.name ?? '?', count: a.count };
          })
          .sort((x, y) => y.count - x.count)
      };
    })
  );
  res.json(data);
}

export async function me(req: AuthedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  const types = await ObjectType.find().lean();
  const typeById = new Map(types.map((t) => [String(t._id), t]));

  const annDocs = await Annotation.find({ authorId: userId, authorRole: 'Researcher' }).select('objectDocId proposedTypeId catalogId').lean();
  const objIds = [...new Set(annDocs.map((a) => a.objectDocId))];
  const objs = await AstronomyObject.find({ _id: { $in: objIds } }).select('status finalTypeId catalogId').lean();
  const objMap = new Map(objs.map((o) => [String(o._id), o]));

  const dist = new Map<string, number>();
  let agreed = 0, resolved = 0;
  for (const a of annDocs) {
    dist.set(String(a.proposedTypeId), (dist.get(String(a.proposedTypeId)) ?? 0) + 1);
    const o = objMap.get(String(a.objectDocId));
    if (o?.status === 'Done' && o.finalTypeId) {
      resolved++;
      if (String(a.proposedTypeId) === String(o.finalTypeId)) agreed++;
    }
  }

  const perCatalog = new Map<string, number>();
  for (const a of annDocs) perCatalog.set(String(a.catalogId), (perCatalog.get(String(a.catalogId)) ?? 0) + 1);
  const catalogIds = [...perCatalog.keys()].map((id) => new Types.ObjectId(id));
  const catalogs = await Catalog.find({ _id: { $in: catalogIds } }).populate('baseTypeId').lean();

  res.json({
    totalAnnotations: annDocs.length,
    resolvedSeen: resolved,
    agreedWithFinal: agreed,
    agreementRate: resolved > 0 ? (agreed / resolved) * 100 : null,
    typeDistribution: [...dist.entries()].map(([typeId, count]) => {
      const t = typeById.get(typeId);
      return { typeId, typeName: t?.name ?? '?', count };
    }).sort((a, b) => b.count - a.count),
    perCard: catalogs.map((c) => ({
      catalogId: c._id,
      name: c.name,
      kind: c.kind,
      roundNumber: c.roundNumber,
      baseType: c.baseTypeId,
      reviewed: perCatalog.get(String(c._id)) ?? 0
    }))
  });
}

export async function recentEvents(_req: AuthedRequest, res: Response): Promise<void> {
  const events = await ReviewEvent.find().sort({ createdAt: -1 }).limit(100).lean();
  const userIds = [...new Set(events.map((e) => String(e.actorId ?? '')).filter(Boolean))];
  const users = await User.find({ _id: { $in: userIds } }).select('username colorHex').lean();
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  res.json(events.map((e) => ({
    id: e._id,
    eventType: e.eventType,
    actorRole: e.actorRole,
    actor: e.actorId ? userMap.get(String(e.actorId)) : null,
    catalogId: e.catalogId,
    objectId: e.objectId,
    payload: e.payload,
    createdAt: e.createdAt
  })));
}
