import { Types } from 'mongoose';
import { Catalog } from '../models/Catalog';
import { Annotation } from '../models/Annotation';
import { AstronomyObject } from '../models/AstronomyObject';
import { ReviewEvent } from '../models/ReviewEvent';
import { recomputeAggregate } from './aggregateService';

/**
 * Are we still allowed to ADD new reviewers to this catalog?
 * Rule: additions are only allowed before any annotation exists for this catalog.
 * Removals are always allowed.
 */
export async function additionsAllowed(catalogId: Types.ObjectId | string): Promise<boolean> {
  return !(await Annotation.exists({ catalogId }));
}

interface ApplyResult {
  added: string[];
  removed: string[];
  rejectedAdds: string[];
  affectedObjects: number;
  revertedToResearcherPending: number;
}

/**
 * Apply a diff to a catalog's reviewer list.
 *  - `add` entries are rejected if any annotation already exists for the catalog (no mid-flight onboarding).
 *  - `remove` entries always succeed and cascade:
 *      - delete that user's Annotations for this catalog
 *      - for each affected object:
 *           if status === 'Done'                 -> leave it (supervisor already resolved)
 *           else if remaining reviewers still cover the new reviewerIds -> recompute aggregate
 *           else -> revert to ResearcherPending and clear aggregate
 *      - emit ReviewEvent per removed user
 */
export async function applyReviewerDiff(
  catalogId: string,
  add: string[],
  remove: string[],
  actorId: Types.ObjectId,
  actorRole: 'Admin' | 'Supervisor' | 'Researcher'
): Promise<ApplyResult> {
  const catalog = await Catalog.findById(catalogId);
  if (!catalog) throw new Error('catalog not found');

  const allowAdd = await additionsAllowed(catalog._id);
  const currentIds = new Set(catalog.reviewerIds.map((id) => String(id)));

  const addedActually: string[] = [];
  const rejectedAdds: string[] = [];

  if (allowAdd) {
    for (const u of add) {
      if (!currentIds.has(u)) {
        currentIds.add(u);
        addedActually.push(u);
      }
    }
  } else {
    for (const u of add) {
      if (!currentIds.has(u)) rejectedAdds.push(u);
    }
  }

  const removedActually: string[] = [];
  for (const u of remove) {
    if (currentIds.has(u)) {
      currentIds.delete(u);
      removedActually.push(u);
    }
  }

  catalog.reviewerIds = [...currentIds].map((s) => new Types.ObjectId(s));
  await catalog.save();

  let affectedObjects = 0;
  let reverted = 0;

  for (const userId of removedActually) {
    // Find every object that user touched in this catalog, before deleting their annotations.
    const docs = await Annotation.find({ catalogId: catalog._id, authorId: userId }).distinct('objectDocId');
    await Annotation.deleteMany({ catalogId: catalog._id, authorId: userId });

    for (const docId of docs as string[]) {
      const obj = await AstronomyObject.findById(docId);
      if (!obj) continue;
      if (obj.status === 'Done') continue; // already resolved; leave history alone
      affectedObjects++;

      const reviewers = await Annotation.find({ objectDocId: docId, authorRole: 'Researcher' }).distinct('authorId');
      const reviewerSet = new Set(reviewers.map((r) => String(r)));
      const required = catalog.reviewerIds.map((r) => String(r));
      const stillCovered = required.length > 0 && required.every((r) => reviewerSet.has(r));

      if (stillCovered) {
        obj.status = 'SupervisorPending';
        await obj.save();
        await recomputeAggregate(docId);
      } else {
        obj.status = reviewerSet.size > 0 ? 'ResearcherPending' : 'Unreviewed';
        obj.aggregate = null;
        await obj.save();
        reverted++;
      }
    }

    await ReviewEvent.create({
      actorId,
      actorRole,
      eventType: 'researcher_active_toggled',
      catalogId: catalog._id,
      payload: { removedUserId: userId, action: 'removed', affectedObjects: docs.length }
    });
  }

  // After any removal, the required roster has shrunk. Sweep ResearcherPending
  // objects in this catalog and promote any now fully covered by the smaller
  // roster — covers the case where the removed user never annotated anything
  // but other reviewers' work is now sufficient on its own.
  if (removedActually.length > 0 && catalog.reviewerIds.length > 0) {
    const required = catalog.reviewerIds.map((r) => String(r));
    const pendingObjs = await AstronomyObject.find({
      catalogId: catalog._id,
      status: 'ResearcherPending'
    });
    for (const obj of pendingObjs) {
      const reviewers = await Annotation.find({
        objectDocId: obj._id,
        authorRole: 'Researcher'
      }).distinct('authorId');
      const reviewerSet = new Set(reviewers.map((r) => String(r)));
      const covered = required.every((r) => reviewerSet.has(r));
      if (covered) {
        obj.status = 'SupervisorPending';
        await obj.save();
        await recomputeAggregate(String(obj._id));
        affectedObjects++;
      }
    }
  }

  if (addedActually.length > 0) {
    await ReviewEvent.create({
      actorId,
      actorRole,
      eventType: 'researcher_active_toggled',
      catalogId: catalog._id,
      payload: { addedUserIds: addedActually, action: 'added' }
    });
  }

  return {
    added: addedActually,
    removed: removedActually,
    rejectedAdds,
    affectedObjects,
    revertedToResearcherPending: reverted
  };
}
