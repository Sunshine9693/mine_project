const express = require('express');
const router = express.Router();
const { chat } = require('../controllers/aiController');
const { transcribe, readAloud } = require('../controllers/voiceController');
const { protect } = require('../middleware/authMiddleware');

router.post('/chat', protect, chat);
router.post('/transcribe', protect, express.raw({ type: 'audio/*', limit: '2mb', inflate: false }), transcribe);
router.post('/speech', protect, readAloud);

module.exports = router;
