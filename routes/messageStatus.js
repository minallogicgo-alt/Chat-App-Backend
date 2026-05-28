import express from 'express';
import { markMessageDelivered, markMessageSeen, markAllMessagesSeen } from '../controllers/messageStatusController.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Mark individual message as delivered
router.post('/:messageId/delivered', markMessageDelivered);

// Mark individual message as seen
router.post('/:messageId/seen', markMessageSeen);

// Mark all messages in chat as seen
router.post('/chat/:chatId/seen-all', markAllMessagesSeen);

export default router;
