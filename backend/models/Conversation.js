const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  role: {
    type: String,
    enum: ['user', 'assistant', 'system'],
    required: true,
  },
  content: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  type: {
    type: String,
    enum: ['message', 'error'],
    default: 'message',
  },
  inputType: {
    type: String,
    enum: ['TEXT', 'VOICE'],
    default: 'TEXT',
  },
  attachments: [{ id: String, name: String, kind: String, pages: Number, _id: false }],
  sources: [{ title: String, url: String, _id: false }],
}, { _id: false });

const ConversationSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  title: {
    type: String,
    default: 'New conversation',
  },
  messages: [MessageSchema],
  attachmentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Attachment' }],
}, {
  timestamps: true,
});

ConversationSchema.index({ userId: 1, updatedAt: -1 });

module.exports = mongoose.model('Conversation', ConversationSchema);
