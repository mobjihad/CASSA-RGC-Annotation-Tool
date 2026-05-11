import { Schema, model, Document, Types } from 'mongoose';
import type { IPoint, ICoordinates } from './Annotation';

export type ObjStatus = 'Unreviewed' | 'ResearcherPending' | 'SupervisorPending' | 'Done';

export interface IVoteBucket {
  typeId: Types.ObjectId;
  count: number;
  percentage: number;
}

export interface IAggregate {
  core: IPoint | null;
  tails: IPoint[];
  openingAngle: number | null;
  voteBreakdown: IVoteBucket[];
  isTie: boolean;
  tailCountMismatch: boolean;
  contributorCount: number;
  computedAt: Date;
}

export interface IAstronomyObject extends Document<string> {
  _id: string;
  objectId: string;
  catalogId: Types.ObjectId;
  csvData: Record<string, unknown>;
  status: ObjStatus;
  finalTypeId: Types.ObjectId | null;
  finalCoordinates: ICoordinates | null;
  finalOpeningAngle: number | null;
  supervisorComment: string | null;
  supervisorUsedAverage: boolean;
  aggregate: IAggregate | null;
  createdAt: Date;
}

const pointSchema = new Schema<IPoint>(
  { x: { type: Number, required: true }, y: { type: Number, required: true } },
  { _id: false }
);

const coordSchema = new Schema<ICoordinates>(
  { core: { type: pointSchema, required: true }, tail1: { type: pointSchema, default: null }, tail2: { type: pointSchema, default: null } },
  { _id: false }
);

const voteBucketSchema = new Schema<IVoteBucket>(
  {
    typeId: { type: Schema.Types.ObjectId, ref: 'ObjectType', required: true },
    count: { type: Number, required: true },
    percentage: { type: Number, required: true }
  },
  { _id: false }
);

const aggregateSchema = new Schema<IAggregate>(
  {
    core: { type: pointSchema, default: null },
    tails: { type: [pointSchema], default: [] },
    openingAngle: { type: Number, default: null },
    voteBreakdown: { type: [voteBucketSchema], default: [] },
    isTie: { type: Boolean, default: false },
    tailCountMismatch: { type: Boolean, default: false },
    contributorCount: { type: Number, default: 0 },
    computedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const schema = new Schema<IAstronomyObject>(
  {
    _id: { type: String, required: true },
    objectId: { type: String, required: true, index: true },
    catalogId: { type: Schema.Types.ObjectId, ref: 'Catalog', required: true, index: true },
    csvData: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['Unreviewed', 'ResearcherPending', 'SupervisorPending', 'Done'], default: 'Unreviewed' },
    finalTypeId: { type: Schema.Types.ObjectId, ref: 'ObjectType', default: null },
    finalCoordinates: { type: coordSchema, default: null },
    finalOpeningAngle: { type: Number, default: null },
    supervisorComment: { type: String, default: null },
    supervisorUsedAverage: { type: Boolean, default: false },
    aggregate: { type: aggregateSchema, default: null }
  },
  { timestamps: { createdAt: true, updatedAt: false }, _id: false }
);

schema.index({ catalogId: 1, status: 1 });
schema.index({ catalogId: 1, finalTypeId: 1 });
schema.index({ catalogId: 1, objectId: 1 }, { unique: true });

export const AstronomyObject = model<IAstronomyObject>('AstronomyObject', schema);

export function buildAstronomyObjectId(catalogId: Types.ObjectId | string, objectId: string): string {
  return `${String(catalogId)}__${objectId}`;
}
