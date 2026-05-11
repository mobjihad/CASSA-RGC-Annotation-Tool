import { Schema, model, Document, Types } from 'mongoose';

export interface IObjectType extends Document {
  _id: Types.ObjectId;
  name: string;
  isPathValid: boolean;
  isActive: boolean;
  shortcutKey: number | null;
}

const schema = new Schema<IObjectType>({
  name: { type: String, required: true, unique: true, trim: true },
  isPathValid: { type: Boolean, default: true },
  isActive: { type: Boolean, default: true },
  shortcutKey: { type: Number, min: 1, max: 9, default: null }
});

schema.index(
  { shortcutKey: 1 },
  { unique: true, partialFilterExpression: { shortcutKey: { $type: 'number' }, isActive: true } }
);

export const ObjectType = model<IObjectType>('ObjectType', schema);
