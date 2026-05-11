import { Schema, model, Document, Types } from 'mongoose';

export type CatalogKind = 'primary' | 'confused' | 'unlabeled';

export interface ICatalog extends Document {
  _id: Types.ObjectId;
  name: string;
  baseTypeId: Types.ObjectId | null;
  csvPath: string;
  imagePath: string;
  outputPath: string;
  kind: CatalogKind;
  roundNumber: number;
  parentCatalogId: Types.ObjectId | null;
  sourceCatalogId: Types.ObjectId | null;
  reviewerIds: Types.ObjectId[];
  createdAt: Date;
}

const schema = new Schema<ICatalog>(
  {
    name: { type: String, required: true, trim: true },
    baseTypeId: { type: Schema.Types.ObjectId, ref: 'ObjectType', default: null, index: true },
    csvPath: { type: String, required: true },
    imagePath: { type: String, required: true },
    outputPath: { type: String, default: '' },
    kind: { type: String, enum: ['primary', 'confused', 'unlabeled'], default: 'primary', required: true },
    roundNumber: { type: Number, default: 1, required: true, min: 1 },
    parentCatalogId: { type: Schema.Types.ObjectId, ref: 'Catalog', default: null },
    sourceCatalogId: { type: Schema.Types.ObjectId, ref: 'Catalog', default: null },
    reviewerIds: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

schema.index({ name: 1, roundNumber: 1, kind: 1 }, { unique: true });
schema.index({ sourceCatalogId: 1, kind: 1, roundNumber: 1 });

export const Catalog = model<ICatalog>('Catalog', schema);
