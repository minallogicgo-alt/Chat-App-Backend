import express from 'express';
import { authenticate } from '../middleware/auth.js';
import User from '../models/User.js';

const router = express.Router();

// Get all users (except current user)
router.get('/', authenticate, async (req, res) => {
  try {
    const users = await User.find({ 
      _id: { $ne: req.user._id },
      isVerified: true 
    }).select('name email avatar isOnline lastSeen');

    res.json({
      success: true,
      users
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users'
    });
  }
});

export default router;
