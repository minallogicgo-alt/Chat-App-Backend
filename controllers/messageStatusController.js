import Message from "../models/Message.js";
import Chat from "../models/Chat.js";
import { isParticipant } from "../utils/chatHelpers.js";
import mongoose from "mongoose";

// @desc    Mark message as delivered
// @route   POST /api/message/:messageId/delivered
// @access  Private (Participants only)
export const markMessageDelivered = async (req, res) => {
  try {
    const { messageId } = req.params;
    const userId = req.user._id;

    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid message ID format",
      });
    }

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: "Message not found",
      });
    }

    // Check if user is participant
    const chat = await Chat.findById(message.chat);
    if (!isParticipant(chat, userId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not a participant of this chat",
      });
    }

    // Don't mark sender's own message as delivered
    if (message.sender.toString() === userId.toString()) {
      return res.status(400).json({
        success: false,
        message: "Cannot mark your own message as delivered",
      });
    }

    // Check if already delivered to this user
    const alreadyDelivered = message.deliveredTo.some(
      delivery => delivery.user.toString() === userId.toString()
    );

    if (!alreadyDelivered) {
      message.deliveredTo.push({ user: userId });
      
      // Update status to delivered if all non-sender participants have received it
      const chat = await Chat.findById(message.chat).populate('participants.user');
      const nonSenderParticipants = chat.participants.filter(
        p => p.user._id.toString() !== message.sender.toString()
      );
      
      if (message.deliveredTo.length >= nonSenderParticipants.length) {
        message.status = 'delivered';
      }
      
      await message.save();

      // Emit socket event for real-time status update
      const io = req.app.get("io");
      if (io) {
        io.to(message.chat.toString()).emit("message-status", {
          messageId: message._id,
          status: "delivered",
          userId: userId,
          chatId: message.chat
        });
      }
    }

    res.json({
      success: true,
      message: "Message marked as delivered",
      data: {
        messageId: message._id,
        status: message.status
      }
    });

  } catch (error) {
    console.error("Error marking message as delivered:", error);
    res.status(500).json({
      success: false,
      message: "Failed to mark message as delivered",
    });
  }
};

// @desc    Mark message as seen
// @route   POST /api/message/:messageId/seen
// @access  Private (Participants only)
export const markMessageSeen = async (req, res) => {
  try {
    const { messageId } = req.params;
    const userId = req.user._id;

    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid message ID format",
      });
    }

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({
        success: false,
        message: "Message not found",
      });
    }

    // Check if user is participant
    const chat = await Chat.findById(message.chat);
    if (!isParticipant(chat, userId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not a participant of this chat",
      });
    }

    // Don't mark sender's own message as seen
    if (message.sender.toString() === userId.toString()) {
      return res.status(400).json({
        success: false,
        message: "Cannot mark your own message as seen",
      });
    }

    // Check if already seen by this user
    const alreadySeen = message.seenBy.some(
      seen => seen.user.toString() === userId.toString()
    );

    if (!alreadySeen) {
      message.seenBy.push({ user: userId });
      
      // Update status to seen if all non-sender participants have seen it
      const chat = await Chat.findById(message.chat).populate('participants.user');
      const nonSenderParticipants = chat.participants.filter(
        p => p.user._id.toString() !== message.sender.toString()
      );
      
      if (message.seenBy.length >= nonSenderParticipants.length) {
        message.status = 'seen';
      }
      
      await message.save();

      // Emit socket event for real-time status update
      const io = req.app.get("io");
      if (io) {
        io.to(message.chat.toString()).emit("message-status", {
          messageId: message._id,
          status: "seen",
          userId: userId,
          chatId: message.chat
        });
      }
    }

    res.json({
      success: true,
      message: "Message marked as seen",
      data: {
        messageId: message._id,
        status: message.status
      }
    });

  } catch (error) {
    console.error("Error marking message as seen:", error);
    res.status(500).json({
      success: false,
      message: "Failed to mark message as seen",
    });
  }
};

// @desc    Mark all messages in chat as seen
// @route   POST /api/chat/:chatId/seen-all
// @access  Private (Participants only)
export const markAllMessagesSeen = async (req, res) => {
  try {
    const { chatId } = req.params;
    const userId = req.user._id;

    if (!mongoose.isValidObjectId(chatId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid chat ID format",
      });
    }

    // Check if user is participant
    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    if (!isParticipant(chat, userId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not a participant of this chat",
      });
    }

    // Find all messages in chat that user hasn't seen (excluding their own)
    const messages = await Message.find({
      chat: chatId,
      sender: { $ne: userId },
      'seenBy.user': { $ne: userId }
    });

    const updatedMessages = [];
    
    for (const message of messages) {
      message.seenBy.push({ user: userId });
      
      // Update status to seen if all participants have seen it
      const chatWithParticipants = await Chat.findById(message.chat).populate('participants.user');
      const nonSenderParticipants = chatWithParticipants.participants.filter(
        p => p.user._id.toString() !== message.sender.toString()
      );
      
      if (message.seenBy.length >= nonSenderParticipants.length) {
        message.status = 'seen';
      }
      
      await message.save();
      updatedMessages.push(message._id);
    }

    // Emit socket event for real-time status update
    const io = req.app.get("io");
    if (io && updatedMessages.length > 0) {
      io.to(chatId).emit("messages-seen", {
        chatId,
        userId,
        messageIds: updatedMessages
      });
    }

    res.json({
      success: true,
      message: `Marked ${updatedMessages.length} messages as seen`,
      data: {
        chatId,
        messagesMarked: updatedMessages.length
      }
    });

  } catch (error) {
    console.error("Error marking all messages as seen:", error);
    res.status(500).json({
      success: false,
      message: "Failed to mark messages as seen",
    });
  }
};
