import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { messageUpload } from '../middleware/upload.js';
import {
  sendMessage,
  getMessages,
  editMessage,
  deleteMessage,
  markMessagesAsRead,
  getUnreadCounts,
} from '../controllers/messageController.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Get unread message counts for all chats
router.get('/unread-count', getUnreadCounts);

// Get messages for a specific chat
router.get('/:chatId', getMessages);

// Send a new message
router.post('/', messageUpload.single('file'), sendMessage);

// Edit a message
router.put('/:messageId', editMessage);

// Delete a message (soft delete)
router.delete('/:messageId', deleteMessage);

// Mark messages as read in a chat
router.post('/:chatId/read', markMessagesAsRead);

export default router;
