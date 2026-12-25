const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation' },
  name: { type: String, required: true, maxlength: 160 },
  mime: { type: String, required: true },
  size: { type: Number, required: true },
  kind: { type: String, enum: ['image', 'document'], required: true },
  data: { type: Buffer, select: false },
  pages: [{ number: Number, text: String, _id: false }],
  expiresAt: { type: Date, default: () => new Date(Date.now() + 86400000) },
}, { timestamps: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('Attachment', schema);
