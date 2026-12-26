const mongoose = require('mongoose');
const { Schema } = mongoose;
const ref = { type: Schema.Types.ObjectId, ref: 'User', required: true };
const threadSchema = new Schema({
  kind: { type: String, enum: ['dm', 'room'], required: true },
  title: { type: String, trim: true, maxlength: 80, default: '' },
  owner: ref,
  members: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  dmKey: { type: String },
  roomKey: { type: String },
  readBy: { type: Map, of: Schema.Types.ObjectId, default: {} },
  session: {
    startedAt: Date, endsAt: Date, startedBy: Schema.Types.ObjectId,
    endedAt: Date, participants: [Schema.Types.ObjectId],
  },
}, { timestamps: true });
threadSchema.index({ dmKey: 1 }, { unique: true, sparse: true });
threadSchema.index({ roomKey: 1 }, { unique: true, sparse: true });
threadSchema.index({ members: 1, updatedAt: -1 });
const messageSchema = new Schema({
  thread: { type: Schema.Types.ObjectId, required: true, index: true }, sender: ref,
  text: { type: String, maxlength: 4000, default: '' },
  clientId: { type: String, required: true, maxlength: 80 },
  image: { id: Schema.Types.ObjectId, mime: String, size: Number },
}, { timestamps: true });
messageSchema.index({ thread: 1, _id: -1 });
messageSchema.index({ thread: 1, sender: 1, clientId: 1 }, { unique: true });
const imageSchema = new Schema({
  thread: { type: Schema.Types.ObjectId, required: true },
  message: { type: Schema.Types.ObjectId, required: true },
  data: { type: Buffer, required: true, select: false }, mime: String,
}, { timestamps: true });
const inviteSchema = new Schema({
  thread: { type: Schema.Types.ObjectId, required: true }, inviter: ref,
  invitee: { type: Schema.Types.ObjectId, required: true },
  status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
}, { timestamps: true });
inviteSchema.index({ thread: 1, invitee: 1 }, { unique: true });
inviteSchema.index({ invitee: 1, status: 1 });
const noteSchema = new Schema({
  thread: { type: Schema.Types.ObjectId, required: true, index: true }, author: ref,
  title: { type: String, required: true, maxlength: 120 },
  text: { type: String, maxlength: 20000, default: '' },
  version: { type: Number, default: 0 },
}, { timestamps: true });
const taskSchema = new Schema({
  thread: { type: Schema.Types.ObjectId, required: true, index: true }, author: ref,
  title: { type: String, required: true, maxlength: 300 }, done: { type: Boolean, default: false },
}, { timestamps: true });
const blockSchema = new Schema({ by: ref, target: { type: Schema.Types.ObjectId, required: true } }, { timestamps: true });
blockSchema.index({ by: 1, target: 1 }, { unique: true });
module.exports = {
  Thread: mongoose.model('SocialThread', threadSchema),
  Message: mongoose.model('SocialMessage', messageSchema),
  Image: mongoose.model('SocialImage', imageSchema),
  Invite: mongoose.model('SocialInvite', inviteSchema),
  SharedNote: mongoose.model('SharedNote', noteSchema),
  SharedTask: mongoose.model('SharedTask', taskSchema),
  Block: mongoose.model('SocialBlock', blockSchema),
};
