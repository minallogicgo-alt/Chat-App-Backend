import express from 'express';
import { authenticate } from '../middleware/auth.js';
import {
  createOneToOneChat,
  createGroupChat,
  getUserChats,
  getChatDetails,
  addParticipant,
  removeParticipant,
  updateGroupChat,
  deleteChat,
  updateParticipantRole,
} from '../controllers/chatController.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Create chats
router.post('/one-to-one', createOneToOneChat);
router.post('/group', createGroupChat);

// Get user's chats (with optional filter by type: ?type=one-to-one or ?type=group)
router.get('/', getUserChats);

// Get single chat details (participants only)
router.get('/:chatId', getChatDetails);

// Update group chat details (admin only)
router.put('/:chatId', updateGroupChat);

// Delete/Archive chat
router.delete('/:chatId', deleteChat);

// Participant management
router.post('/:chatId/participants', addParticipant);
router.delete('/:chatId/participants/:userId', removeParticipant);
router.put('/:chatId/participants/:userId/role', updateParticipantRole);

export default router;
