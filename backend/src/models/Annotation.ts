import { Schema, model, Document, Types } from 'mongoose';

export type AnnotationAuthor = 'Researcher' | 'Supervisor';

export interface IPoint { x: number; y: number; }

export interface ICoordinates {
  core: IPoint;
  tail1?: IPoint | null;
  tail2?: IPoint | null;
}

export interface IAnnotation extends Document {
  _id: Types.ObjectId;
  objectDocId: string;
  objectId: string;
  catalogId: Types.ObjectId;
  authorId: Types.ObjectId;
  authorRole: AnnotationAuthor;
  proposedTypeId: Types.ObjectId;
  coordinates: ICoordinates | null;
  openingAngle: number | null;
  createdAt: Date;
}

const pointSchema = new Schema<IPoint>({ x: { type: Number, required: true }, y: { type: Number, required: true } }, { _id: false });

const coordSchema = new Schema<ICoordinates>(
  { core: { type: pointSchema, required: true }, tail1: { type: pointSchema, default: null }, tail2: { type: pointSchema, default: null } },
  { _id: false }
);

const schema = new Schema<IAnnotation>(
  {
    objectDocId: { type: String, ref: 'AstronomyObject', required: true, index: true },
    objectId: { type: String, required: true, index: true },
    catalogId: { type: Schema.Types.ObjectId, ref: 'Catalog', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    authorRole: { type: String, enum: ['Researcher', 'Supervisor'], required: true },
    proposedTypeId: { type: Schema.Types.ObjectId, ref: 'ObjectType', required: true },
    coordinates: { type: coordSchema, default: null },
    openingAngle: { type: Number, default: null }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

schema.index({ objectDocId: 1, authorId: 1 }, { unique: true });
schema.index({ catalogId: 1, authorId: 1 });

export const Annotation = model<IAnnotation>('Annotation', schema);
