import Message from "../models/Message.js";
import Chat from "../models/Chat.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { isParticipant } from "../utils/chatHelpers.js";
import NotificationService from "../services/notificationService.js";

// @desc    Send a message
// @route   POST /api/message
// @access  Private (Participants only)
export const sendMessage = async (req, res) => {
  try {
    const { chatId, content, replyTo } = req.body;
    let { messageType = "text" } = req.body;
    const senderId = req.user._id;

    // Validate ObjectId
    if (!mongoose.isValidObjectId(chatId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid chat ID format",
      });
    }

    if (!chatId) {
      return res.status(400).json({
        success: false,
        message: "Please provide chat ID",
      });
    }

    // A message must have either content or media
    if ((!content || !content.trim()) && !req.file) {
      return res.status(400).json({
        success: false,
        message: "Please provide message content or a file",
      });
    }

    // Check if chat exists
    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    // Check if user is participant
    if (!isParticipant(chat, senderId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not a participant of this chat",
      });
    }

    let media = undefined;
    if (req.file) {
      // Determine message type based on MIME type
      if (req.file.mimetype.startsWith("image/")) {
        messageType = "image";
      } else if (req.file.mimetype.startsWith("video/")) {
        messageType = "video";
      } else if (req.file.mimetype.startsWith("audio/")) {
        messageType = "audio";
      } else if (req.file.mimetype === "application/pdf") {
        messageType = "pdf";
      } else {
        messageType = "file";
      }
      
      // Create comprehensive media object
      media = {
        url: req.file.path,
        originalname: req.file.originalname,
        filename: req.file.filename,
        mimetype: req.file.mimetype,
        size: req.file.size,
        resource_type: req.file.resource_type || 'auto'
      };
    }

    // Create message
    const message = await Message.create({
      sender: senderId,
      chat: chatId,
      content: content ? content.trim() : "",
      messageType,
      media,
      replyTo: replyTo || undefined,
    });

    // Update chat's last message
    chat.lastMessage = message._id;

    // Increment unread count for all participants except sender
    chat.participants.forEach((participant) => {
      if (participant.user.toString() !== senderId.toString()) {
        chat.incrementUnreadCount(participant.user);
      }
    });

    await chat.save();

    // Populate sender info
    const populatedMessage = await Message.findById(message._id)
      .populate("sender", "name avatar")
      .populate({
        path: "replyTo",
        populate: { path: "sender", select: "name avatar" }
      })
      .lean();

    // Emit socket event for real-time messaging
    const io = req.app.get("io");
    if (io) {
      console.log(`Emitting new-message to chat ${chatId}:`, populatedMessage.content);
      console.log('Message status on send:', populatedMessage.status); // Should be 'sent');
      
      // Get all sockets for the sender and force them to join the chat room
      const { onlineUsers } = await import('../socket/socketHandler.js');
      const senderSockets = onlineUsers.get(senderId.toString());
      
      if (senderSockets) {
        for (const socketId of senderSockets) {
          const socket = io.sockets.sockets.get(socketId);
          if (socket) {
            await socket.join(chatId);
            console.log(`Forced socket ${socketId} to join chat ${chatId}`);
          }
        }
      }
      
      // Broadcast to all clients in the chat room INCLUDING sender
      io.in(chatId).emit("new-message", {
        chatId,
        message: populatedMessage,
      });

      console.log('Message emitted to room:', chatId);
    }

    // Send push notifications to participants not currently in the room
    console.log('[MessageController] Starting push notification process...');
    try {
      const io = req.app.get("io");
      const roomSockets = io?.sockets?.adapter?.rooms?.get(chatId) || new Set();
      const { onlineUsers } = await import('../socket/socketHandler.js');

      // Get all participants except sender and those currently in the room
      const participantIds = chat.participants
        .filter(p => {
          const participantId = p.user.toString();
          
          // Don't send to sender
          if (participantId === senderId.toString()) return false;

          // Check if user is already in the chat room with any of their devices/tabs
          const userSockets = onlineUsers.get(participantId);
          if (userSockets) {
            const isAnySocketInRoom = Array.from(userSockets).some(sId => roomSockets.has(sId));
            if (isAnySocketInRoom) {
              console.log(`[MessageController] User ${participantId} is already in the chat room, skipping push notification`);
              return false;
            }
          }
          
          return true;
        })
        .map(p => p.user);

      console.log('[MessageController] Sending notifications to', participantIds.length, 'participants who are not in room');

      // Send notification to each participant
      for (const participantId of participantIds) {
        console.log('[MessageController] Sending notification to participant:', participantId);
        const notificationResult = await NotificationService.sendChatMessageNotification(
          senderId,
          participantId,
          populatedMessage,
          chatId
        );
        
        if (notificationResult.success) {
          console.log('[MessageController] Notification sent successfully to', participantId, 
                      '- Success count:', notificationResult.successCount, 
                      '- Total tokens:', notificationResult.totalTokens);
        } else {
          console.warn('[MessageController] Failed to send notification to', participantId, '- Error:', notificationResult.error);
        }
      }
      console.log('[MessageController] Push notification process completed');
    } catch (notificationError) {
      console.error('[MessageController] Error sending push notifications:', notificationError);
      console.error('[MessageController] Error stack:', notificationError.stack);
      // Don't fail the message sending if notification fails
    }

    res.status(201).json({
      success: true,
      message: "Message sent successfully",
      data: populatedMessage,
    });
  } catch (error) {
    console.error("Send message error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to send message",
    });
  }
};

// @desc    Get messages for a chat
// @route   GET /api/message/:chatId
// @access  Private (Participants only)
export const getMessages = async (req, res) => {
  try {
    const { chatId } = req.params;
    const userId = req.user._id;
    const { page = 1, limit = 20 } = req.query;

    // Validate ObjectId
    if (!mongoose.isValidObjectId(chatId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid chat ID format",
      });
    }

    // Check if chat exists
    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    // Check if user is participant
    if (!isParticipant(chat, userId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not a participant of this chat",
      });
    }

    // Parse pagination
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const skip = (pageNum - 1) * limitNum;

    // Get messages with pagination (newest first)
    const messages = await Message.find({
      chat: chatId,
      isDeleted: false,
    })
      .populate("sender", "name avatar")
      .populate("seenBy.user", "name avatar")
      .populate("reactions.users", "name avatar")
      .populate({
        path: "replyTo",
        populate: { path: "sender", select: "name avatar" }
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum);

    // Get total count for pagination
    const totalMessages = await Message.countDocuments({
      chat: chatId,
      isDeleted: false,
    });

    // Reverse messages to show in chronological order
    messages.reverse();

    // Debug: Log reactions data
    console.log('=== DEBUG: Messages with reactions ===');
    messages.forEach((msg, index) => {
      if (msg.reactions && msg.reactions.length > 0) {
        console.log(`Message ${index} (${msg._id}):`, {
          content: msg.content?.substring(0, 50) + '...',
          reactions: msg.reactions,
          reactionsCount: msg.reactions.length
        });
      }
    });
    console.log('=== END DEBUG ===');

    // Reset unread count for this user in this chat
    chat.resetUnreadCount(userId);
    await chat.save();

    res.status(200).json({
      success: true,
      count: messages.length,
      total: totalMessages,
      page: pageNum,
      pages: Math.ceil(totalMessages / limitNum),
      messages,
    });
  } catch (error) {
    console.error("Get messages error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve messages",
    });
  }
};

// @desc    Edit a message
// @route   PUT /api/message/:messageId
// @access  Private (Sender only)
export const editMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { content } = req.body;
    const userId = req.user._id;

    // Validate ObjectId
    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid message ID format",
      });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please provide new content",
      });
    }

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        message: "Message not found",
      });
    }

    // Check if user is the sender
    if (message.sender.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You can only edit your own messages",
      });
    }

    // Check if message is deleted
    if (message.isDeleted) {
      return res.status(400).json({
        success: false,
        message: "Cannot edit deleted message",
      });
    }

    // Update message
    message.content = content.trim();
    message.editedAt = new Date();
    await message.save();

    const updatedMessage = await Message.findById(messageId).populate(
      "sender",
      "name avatar"
    );

    // Emit socket event
    const io = req.app.get("io");
    if (io) {
      io.to(message.chat.toString()).emit("message-edited", {
        messageId,
        chatId: message.chat,
        content: updatedMessage.content,
        editedAt: updatedMessage.editedAt,
      });
    }

    res.status(200).json({
      success: true,
      message: "Message edited successfully",
      data: updatedMessage,
    });
  } catch (error) {
    console.error("Edit message error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to edit message",
    });
  }
};

// @desc    Delete a message (soft delete)
// @route   DELETE /api/message/:messageId
// @access  Private (Sender or Admin)
export const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const userId = req.user._id;

    // Validate ObjectId
    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid message ID format",
      });
    }

    const message = await Message.findById(messageId).populate("chat");

    if (!message) {
      return res.status(404).json({
        success: false,
        message: "Message not found",
      });
    }

    const chat = await Chat.findById(message.chat._id || message.chat);

    // Check if user is the sender or admin
    const isSender = message.sender.toString() === userId.toString();
    const isAdmin = chat.participants.find(
      (p) => p.user.toString() === userId.toString() && p.role === "admin"
    );

    if (!isSender && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "You can only delete your own messages or be an admin",
      });
    }

    // Soft delete
    message.isDeleted = true;
    message.content = "This message has been deleted";
    await message.save();

    // Emit socket event
    const io = req.app.get("io");
    if (io) {
      io.to(message.chat._id || message.chat.toString()).emit(
        "message-deleted",
        {
          messageId,
          chatId: message.chat._id || message.chat,
        }
      );
    }

    res.status(200).json({
      success: true,
      message: "Message deleted successfully",
    });
  } catch (error) {
    console.error("Delete message error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete message",
    });
  }
};

// @desc    Mark messages as read
// @route   POST /api/message/:chatId/read
// @access  Private (Participants only)
export const markMessagesAsRead = async (req, res) => {
  try {
    const { chatId } = req.params;
    const userId = req.user._id;

    // Validate ObjectId
    if (!mongoose.isValidObjectId(chatId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid chat ID format",
      });
    }

    // Check if chat exists
    const chat = await Chat.findById(chatId);
    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    // Check if user is participant
    if (!isParticipant(chat, userId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not a participant of this chat",
      });
    }

    // Efficient update: Add user to seenBy array for all unread messages
    const updateResult = await Message.updateMany(
      {
        chat: chatId,
        "seenBy.user": { $ne: userId },
        sender: { $ne: userId },
        isDeleted: false,
      },
      {
        $push: {
          seenBy: {
            user: userId,
            seenAt: new Date(),
          },
        },
      }
    );

    // Update status to 'seen' for messages now fully read
    const totalParticipants = chat.participants.length;
    await Message.updateMany(
      {
        chat: chatId,
        $expr: { $gte: [{ $size: "$seenBy" }, totalParticipants - 1] },
        status: { $ne: "seen" },
      },
      { $set: { status: "seen" } }
    );

    // Reset unread count for this user
    chat.resetUnreadCount(userId);
    await chat.save();

    // Emit socket event for real-time status updates
    const io = req.app.get("io");
    if (io) {
      // Emit individual message status updates for each message that was marked as read
      const updatedMessages = await Message.find({
        chat: chatId,
        "seenBy.user": userId,
        sender: { $ne: userId },
        isDeleted: false,
      }).populate('sender', 'name avatar');
      
      updatedMessages.forEach(message => {
        io.to(chatId).emit('message-status', {
          messageId: message._id,
          status: 'seen',
          userId,
          chatId
        });
      });
      
      // Also emit the bulk read event for chat list updates
      io.to(chatId).emit("messages-read", {
        chatId,
        userId,
        readCount: updateResult.modifiedCount,
      });
    }

    res.status(200).json({
      success: true,
      message: `${updateResult.modifiedCount} messages marked as read`,
      readCount: updateResult.modifiedCount,
    });
  } catch (error) {
    console.error("Mark messages as read error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to mark messages as read",
    });
  }
};

// @desc    Get unread message count for all chats
// @route   GET /api/message/unread-count
// @access  Private
export const getUnreadCounts = async (req, res) => {
  try {
    const userId = req.user._id;

    // Get all chats where user is participant
    const chats = await Chat.find({
      "participants.user": userId,
      isActive: true,
    });

    const unreadCounts = {};
    chats.forEach((chat) => {
      unreadCounts[chat._id] = chat.getUnreadCount(userId);
    });

    const totalUnread = Object.values(unreadCounts).reduce(
      (sum, count) => sum + count,
      0
    );

    res.status(200).json({
      success: true,
      totalUnread,
      unreadCounts,
    });
  } catch (error) {
    console.error("Get unread counts error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to get unread counts",
    });
  }
};
