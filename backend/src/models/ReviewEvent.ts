import { Schema, model, Document, Types } from 'mongoose';

export type ReviewEventType =
  | 'researcher_grid_pick'
  | 'researcher_draw'
  | 'researcher_batch_confirm'
  | 'supervisor_open_modal'
  | 'supervisor_resolve'
  | 'supervisor_use_average'
  | 'supervisor_grid_confirm'
  | 'tie_flagged'
  | 'tail_count_mismatch_flagged'
  | 'confused_card_spawned'
  | 'confused_object_enrolled'
  | 'round_spawned'
  | 'researcher_active_toggled';

export interface IReviewEvent extends Document {
  _id: Types.ObjectId;
  actorId: Types.ObjectId | null;
  actorRole: 'Admin' | 'Supervisor' | 'Researcher' | 'System';
  eventType: ReviewEventType;
  catalogId: Types.ObjectId | null;
  objectDocId: string | null;
  objectId: string | null;
  payload: Record<string, unknown>;
  createdAt: Date;
}

const schema = new Schema<IReviewEvent>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actorRole: { type: String, enum: ['Admin', 'Supervisor', 'Researcher', 'System'], required: true },
    eventType: { type: String, required: true, index: true },
    catalogId: { type: Schema.Types.ObjectId, ref: 'Catalog', default: null, index: true },
    objectDocId: { type: String, ref: 'AstronomyObject', default: null, index: true },
    objectId: { type: String, default: null },
    payload: { type: Schema.Types.Mixed, default: {} }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

schema.index({ catalogId: 1, eventType: 1, createdAt: -1 });
schema.index({ actorId: 1, createdAt: -1 });

export const ReviewEvent = model<IReviewEvent>('ReviewEvent', schema);
