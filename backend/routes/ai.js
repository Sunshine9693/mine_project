const express = require('express');
const router = express.Router();
const { chat } = require('../controllers/aiController');
const { protect } = require('../middleware/authMiddleware');
const attachments = require('../controllers/attachmentController');

router.post('/chat', protect, chat);
router.post('/attachments', protect, express.json({ limit: '5mb' }), attachments.upload);
router.get('/attachments', protect, attachments.list);
router.delete('/attachments/:id', protect, attachments.remove);

module.exports = router;
