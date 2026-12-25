const express = require('express');
const router = express.Router();
const { chat } = require('../controllers/aiController');
const { protect } = require('../middleware/authMiddleware');
const attachments = require('../controllers/attachmentController');
const vision = require('../controllers/visionController');

router.post('/chat', protect, chat);
router.post('/vision/analyze', protect, vision.analyze);
router.post('/vision/search', protect, vision.search);
router.post('/attachments', protect, express.json({ limit: '5mb' }), attachments.upload);
router.get('/attachments', protect, attachments.list);
router.delete('/attachments/:id', protect, attachments.remove);

module.exports = router;
