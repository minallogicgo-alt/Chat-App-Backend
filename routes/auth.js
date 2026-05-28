import express from 'express';
import rateLimit from 'express-rate-limit';
import { register, verifyOTP, resendOTP, login, getMe, logout, updateProfile, forgotPassword, resetPassword, getAllUsers, addFCMToken, removeFCMToken, updateTokenActivity } from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import { resetPasswordFormTemplate } from '../utils/resetPasswordForm.js';

const router = express.Router();

// Rate limiting for sensitive endpoints
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per window
  message: { success: false, message: 'Too many OTP attempts. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 attempts per window
  message: { success: false, message: 'Too many login attempts. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/register', upload.single('avatar'), register);
router.post('/verify-otp', otpLimiter, verifyOTP);
router.post('/resend-otp', otpLimiter, resendOTP);
router.post('/login', loginLimiter, login);
router.get('/profile', authenticate, getMe);
router.post('/logout', authenticate, logout);
router.put('/profile', authenticate, upload.single('avatar'), updateProfile);
router.post('/forgot-password', forgotPassword);
router.get('/reset-password/:token', (req, res) => {
  const { token } = req.params;
  res.send(resetPasswordFormTemplate(token));
});
router.post('/reset-password/:token', resetPassword);
router.get('/users', authenticate, getAllUsers);

// FCM Token management routes
router.post('/fcm-token', authenticate, addFCMToken);
router.delete('/fcm-token', authenticate, removeFCMToken);
router.put('/fcm-token/activity', authenticate, updateTokenActivity);

export default router;
