const Attachment = require('../models/Attachment');
const Conversation = require('../models/Conversation');
const { upload, metadata } = require('../services/attachmentService');
exports.upload = async (req, res) => {
  try { return res.status(201).json({ success: true, attachment: await upload(req.user.id, req.body) }); }
  catch (error) { return res.status(error.status || 400).json({ success: false, message: error.status ? error.message : 'This file could not be read. Try a supported, unencrypted file.' }); }
};
exports.list = async (req, res) => {
  try {
    const items = await Attachment.find({ userId: req.user.id }).sort({ createdAt: -1 }).select('-pages');
    res.json({ success: true, attachments: items.map(metadata) });
  } catch { res.status(500).json({ success: false, message: 'Could not load files.' }); }
};
exports.remove = async (req, res) => {
  try {
    const file = await Attachment.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    if (!file) return res.status(404).json({ success: false, message: 'File not found.' });
    await Conversation.updateMany({ userId: req.user.id }, { $pull: { attachmentIds: file._id } });
    res.json({ success: true });
  } catch { res.status(400).json({ success: false, message: 'Invalid file id.' }); }
};
