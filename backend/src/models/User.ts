import { Schema, model, Document, Types } from 'mongoose';

export type UserRole = 'Researcher' | 'Supervisor' | 'Admin';

export interface IUser extends Document {
  _id: Types.ObjectId;
  username: string;
  password: string;
  role: UserRole;
  isActive: boolean;
  colorHex: string;
  lastActive: Date;
  createdAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    username: { type: String, required: true, unique: true, index: true, trim: true },
    password: { type: String, required: true },
    role: { type: String, enum: ['Researcher', 'Supervisor', 'Admin'], required: true },
    isActive: { type: Boolean, default: true },
    colorHex: { type: String, default: '#4f46e5' },
    lastActive: { type: Date, default: () => new Date() }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const User = model<IUser>('User', userSchema);
