import express from 'express';
import Message from '../models/Message.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// Add reaction to message
router.post('/message/:messageId/reaction', authenticate, async (req, res) => {
    try {
        const { emoji } = req.body;
        const { messageId } = req.params;
        const userId = req.user._id;

        const message = await Message.findById(messageId);
        if (!message) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        // Check if user already reacted with this emoji
        const existingReaction = message.reactions.find(
            r => r.emoji === emoji && r.users.includes(userId)
        );

        if (existingReaction) {
            return res.status(400).json({ success: false, message: 'Already reacted with this emoji' });
        }

        // Find existing reaction with this emoji or create new one
        let reaction = message.reactions.find(r => r.emoji === emoji);
        
        if (reaction) {
            reaction.users.push(userId);
            reaction.count = reaction.users.length;
        } else {
            reaction = {
                emoji,
                users: [userId],
                count: 1
            };
            message.reactions.push(reaction);
        }

        await message.save();

        // Populate user info for response
        await message.populate('reactions.users', 'name avatar');

        res.json({ 
            success: true, 
            reactions: message.reactions,
            message: 'Reaction added successfully' 
        });

    } catch (error) {
        console.error('Error adding reaction:', error);
        res.status(500).json({ success: false, message: 'Failed to add reaction' });
    }
});

// Remove reaction from message
router.delete('/message/:messageId/reaction', authenticate, async (req, res) => {
    try {
        const { emoji } = req.body;
        const { messageId } = req.params;
        const userId = req.user._id;

        const message = await Message.findById(messageId);
        if (!message) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        // Find and remove the reaction
        const reactionIndex = message.reactions.findIndex(
            r => r.emoji === emoji
        );

        if (reactionIndex === -1) {
            return res.status(404).json({ success: false, message: 'Reaction not found' });
        }

        const reaction = message.reactions[reactionIndex];
        reaction.users = reaction.users.filter(id => id.toString() !== userId.toString());
        reaction.count = reaction.users.length;

        // Remove reaction entirely if no users left
        if (reaction.users.length === 0) {
            message.reactions.splice(reactionIndex, 1);
        }

        await message.save();

        // Populate user info for response
        await message.populate('reactions.users', 'name avatar');

        res.json({ 
            success: true, 
            reactions: message.reactions,
            message: 'Reaction removed successfully' 
        });

    } catch (error) {
        console.error('Error removing reaction:', error);
        res.status(500).json({ success: false, message: 'Failed to remove reaction' });
    }
});

// Get all reactions for a message
router.get('/message/:messageId/reactions', authenticate, async (req, res) => {
    try {
        const { messageId } = req.params;

        const message = await Message.findById(messageId).populate('reactions.users', 'name avatar');
        if (!message) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        res.json({ 
            success: true, 
            reactions: message.reactions 
        });

    } catch (error) {
        console.error('Error fetching reactions:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch reactions' });
    }
});

export default router;
