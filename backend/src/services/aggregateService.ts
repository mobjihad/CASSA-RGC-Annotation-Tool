import { Types } from 'mongoose';
import { AstronomyObject, IAggregate, IVoteBucket } from '../models/AstronomyObject';
import { Annotation } from '../models/Annotation';
import { ReviewEvent } from '../models/ReviewEvent';
import { aggregateAnnotations, AggregateInputAnnotation } from '../utils/geometry';

export async function recomputeAggregate(objectDocId: string): Promise<IAggregate | null> {
  const obj = await AstronomyObject.findById(objectDocId);
  if (!obj) return null;

  const annotations = await Annotation.find({ objectDocId, authorRole: 'Researcher' }).lean();
  if (annotations.length === 0) {
    obj.aggregate = null;
    await obj.save();
    return null;
  }

  const input: AggregateInputAnnotation[] = annotations.map((a) => ({
    authorId: String(a.authorId),
    proposedTypeId: String(a.proposedTypeId),
    coordinates: a.coordinates as AggregateInputAnnotation['coordinates']
  }));
  const result = aggregateAnnotations(input);

  const voteBreakdown: IVoteBucket[] = result.voteBreakdown.map((v) => ({
    typeId: new Types.ObjectId(v.typeId),
    count: v.count,
    percentage: v.percentage
  }));

  const aggregate: IAggregate = {
    core: result.core,
    tails: result.tails,
    openingAngle: result.openingAngle,
    voteBreakdown,
    isTie: result.isTie,
    tailCountMismatch: result.tailCountMismatch,
    contributorCount: result.contributorCount,
    computedAt: new Date()
  };

  obj.aggregate = aggregate;
  await obj.save();

  if (result.isTie) {
    await ReviewEvent.create({
      actorRole: 'System',
      eventType: 'tie_flagged',
      catalogId: obj.catalogId,
      objectDocId: obj._id,
      objectId: obj.objectId,
      payload: { voteBreakdown: result.voteBreakdown }
    });
  }
  if (result.tailCountMismatch) {
    await ReviewEvent.create({
      actorRole: 'System',
      eventType: 'tail_count_mismatch_flagged',
      catalogId: obj.catalogId,
      objectDocId: obj._id,
      objectId: obj.objectId,
      payload: { contributorCount: result.contributorCount }
    });
  }
  return aggregate;
}

export function pickDefaultFinalTypeId(aggregate: IAggregate | null): string | null {
  if (!aggregate || aggregate.isTie || aggregate.voteBreakdown.length === 0) return null;
  return String(aggregate.voteBreakdown[0].typeId);
}
