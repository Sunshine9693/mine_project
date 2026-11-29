const express = require('express');
const router = express.Router();
const { me, logout } = require('../controllers/authController');
const { migrate } = require('../controllers/firebaseAuthController');
const User = require('../models/User');
const { protect } = require('../middleware/authMiddleware');

// Public routes
const useFirebase = (req, res) => res.status(410).json({ success: false, message: 'Please use Firebase Authentication to sign in.' });
router.post('/register', useFirebase);
router.post('/login', useFirebase);
router.post('/migrate', migrate);
router.post('/registration-check', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ success: false, message: 'Please enter a valid email.' });
    if (await User.exists({ email })) return res.status(409).json({ success: false, message: 'An AURA account already exists. Sign in with your original password to migrate it.' });
    return res.json({ success: true });
  } catch (error) { return next(error); }
});

// Protected routes
router.get('/me', protect, me);
router.post('/logout', logout);

module.exports = router;
