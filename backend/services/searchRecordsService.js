const Note = require('../models/Note');
const Task = require('../models/Task');
const Reminder = require('../models/Reminder');
const Conversation = require('../models/Conversation');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const searchRecords = async (userId, query, models = { Note, Task, Reminder, Conversation }) => {
  const value = String(query || '').trim();
  if (!value || value.length > 200) throw Object.assign(new Error('Enter a search term between 1 and 200 characters.'), { status: 400 });
  const pattern = new RegExp(escapeRegex(value), 'i');
  const definitions = [
    ['note', models.Note, ['title', 'content', 'tags'], '/notes'],
    ['task', models.Task, ['title', 'description', 'category'], '/tasks'],
    ['reminder', models.Reminder, ['title', 'description'], '/reminders'],
    ['conversation', models.Conversation, ['title', 'messages.content'], '/assistant'],
  ];
  const groups = await Promise.all(definitions.map(async ([type, Model, fields, path]) => {
    const records = await Model.find({ userId, $or: fields.map((field) => ({ [field]: pattern })) }).sort({ updatedAt: -1 }).limit(20).lean();
    return records.map((record) => ({ id: String(record._id), type, title: record.title, preview: String(record.content || record.description || record.messages?.at(-1)?.content || '').slice(0, 240), updatedAt: record.updatedAt, path: type === 'conversation' ? `${path}?conversation=${record._id}` : path }));
  }));
  return groups.flat().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
};
module.exports = { searchRecords, escapeRegex };
