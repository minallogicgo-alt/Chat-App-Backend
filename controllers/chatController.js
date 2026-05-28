import Chat from "../models/Chat.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { isParticipant, isAdmin } from "../utils/chatHelpers.js";

// @desc    Create one-to-one chat
// @route   POST /api/chats/one-to-one
// @access  Private
export const createOneToOneChat = async (req, res) => {
  try {
    const { participantId } = req.body;
    const currentUserId = req.user._id;

    if (!participantId) {
      return res.status(400).json({
        success: false,
        message: "Please provide participant ID",
      });
    }

    // Check if participant exists
    const participant = await User.findById(participantId);
    if (!participant) {
      return res.status(404).json({
        success: false,
        message: "Participant not found",
      });
    }

    // Prevent creating chat with yourself
    if (participantId === currentUserId.toString()) {
      return res.status(400).json({
        success: false,
        message: "Cannot create chat with yourself",
      });
    }

    // Check if one-to-one chat already exists between these users
    const existingChat = await Chat.findOne({
      isGroup: false,
      "participants.user": { $all: [currentUserId, participantId] },
      $expr: { $eq: [{ $size: "$participants" }, 2] },
    });

    if (existingChat) {
      return res.status(200).json({
        success: true,
        message: "Chat already exists",
        chat: await existingChat.populate("participants.user", "name avatar status isOnline"),
      });
    }

    // Create new one-to-one chat
    const chat = await Chat.create({
      isGroup: false,
      createdBy: currentUserId,
      participants: [
        { user: currentUserId, role: "admin" },
        { user: participantId, role: "member" },
      ],
    });

    const populatedChat = await Chat.findById(chat._id).populate(
      "participants.user",
      "name avatar status isOnline"
    );

    res.status(201).json({
      success: true,
      message: "One-to-one chat created successfully",
      chat: populatedChat,
    });
  } catch (error) {
    console.error("Create one-to-one chat error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create chat",
    });
  }
};

// @desc    Create group chat
// @route   POST /api/chats/group
// @access  Private
export const createGroupChat = async (req, res) => {
  try {
    const { groupName, groupDescription, participantIds } = req.body;
    const currentUserId = req.user._id;

    if (!groupName || !groupName.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please provide group name",
      });
    }

    if (!participantIds || !Array.isArray(participantIds) || participantIds.length < 1) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one participant",
      });
    }

    // Check for duplicate participant IDs
    const uniqueParticipantIds = [...new Set(participantIds)];
    if (participantIds.length !== uniqueParticipantIds.length) {
      return res.status(400).json({
        success: false,
        message: "Duplicate participant IDs are not allowed",
        duplicates: participantIds.filter((id, index) => participantIds.indexOf(id) !== index)
      });
    }

    // Validate ObjectId format for all participant IDs
    for (const id of uniqueParticipantIds) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          success: false,
          message: `Invalid participant ID format: "${id}". ObjectId must be a 24-character hex string.`,
          invalidId: id
        });
      }
    }

    // Validate all participants exist
    const participants = await User.find({
      _id: { $in: uniqueParticipantIds },
    });

    if (participants.length !== uniqueParticipantIds.length) {
      return res.status(404).json({
        success: false,
        message: "One or more participants not found",
      });
    }

    // Include creator in participants if not already included
    const allParticipantIds = uniqueParticipantIds.includes(currentUserId.toString())
      ? uniqueParticipantIds
      : [currentUserId.toString(), ...uniqueParticipantIds];

    // Create participants array with roles
    const participantsArray = allParticipantIds.map((id) => ({
      user: id,
      role: id === currentUserId.toString() ? "admin" : "member",
    }));

    const chat = await Chat.create({
      isGroup: true,
      createdBy: currentUserId,
      groupName: groupName.trim(),
      groupDescription: groupDescription?.trim() || "",
      participants: participantsArray,
    });

    const populatedChat = await Chat.findById(chat._id).populate(
      "participants.user",
      "name avatar status isOnline"
    );

    res.status(201).json({
      success: true,
      message: "Group chat created successfully",
      chat: populatedChat,
    });
  } catch (error) {
    console.error("Create group chat error:", error);
    console.error("Error details:", {
      message: error.message,
      name: error.name,
      stack: error.stack
    });
    res.status(500).json({
      success: false,
      message: "Failed to create group chat",
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// @desc    Get all chats for current user
// @route   GET /api/chats
// @access  Private
export const getUserChats = async (req, res) => {
  try {
    const { type, page = 1, limit = 20 } = req.query; // 'one-to-one' or 'group'
    const currentUserId = req.user._id;

    // Validate pagination parameters
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const skip = (pageNum - 1) * limitNum;

    if (pageNum < 1 || limitNum < 1 || limitNum > 100) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters. Page must be >= 1, limit must be between 1-100",
      });
    }

    let query = {
      "participants.user": currentUserId,
      isActive: true,
    };

    if (type === "one-to-one") {
      query.isGroup = false;
    } else if (type === "group") {
      query.isGroup = true;
    }

    const [chats, total] = await Promise.all([
      Chat.find(query)
        .populate("participants.user", "name avatar status isOnline lastSeen")
        .populate("lastMessage")
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Chat.countDocuments(query)
    ]);

    // Format chats for response
    const formattedChats = chats.map((chat) => {
      const chatObj = chat.toObject();
      
      // For one-to-one chats, set chat name to other participant's name
      if (!chat.isGroup) {
        const otherParticipant = chat.participants.find(
          (p) => p.user._id.toString() !== currentUserId.toString()
        );
        if (otherParticipant) {
          chatObj.displayName = otherParticipant.user.name;
          chatObj.displayAvatar = otherParticipant.user.avatar;
        }
      }

      // Get unread count for current user
      chatObj.unreadCount = chat.getUnreadCount(currentUserId);

      return chatObj;
    });

    res.status(200).json({
      success: true,
      count: formattedChats.length,
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum),
      chats: formattedChats,
    });
  } catch (error) {
    console.error("Get user chats error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve chats",
    });
  }
};

// @desc    Get single chat details
// @route   GET /api/chats/:chatId
// @access  Private (Participants only)
export const getChatDetails = async (req, res) => {
  try {
    const { chatId } = req.params;
    const currentUserId = req.user._id;

    const chat = await Chat.findById(chatId)
      .populate("participants.user", "name avatar status isOnline lastSeen")
      .populate("lastMessage");

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    // Check if user is participant
    if (!isParticipant(chat, currentUserId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You are not a participant of this chat",
      });
    }

    // Reset unread count for this user
    chat.resetUnreadCount(currentUserId);
    await chat.save();

    const chatObj = chat.toObject();
    
    // For one-to-one chats, set display info
    if (!chat.isGroup) {
      const otherParticipant = chat.participants.find(
        (p) => p.user._id.toString() !== currentUserId.toString()
      );
      if (otherParticipant) {
        chatObj.displayName = otherParticipant.user.name;
        chatObj.displayAvatar = otherParticipant.user.avatar;
      }
    }

    res.status(200).json({
      success: true,
      chat: chatObj,
    });
  } catch (error) {
    console.error("Get chat details error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve chat details",
    });
  }
};

// @desc    Add participant to group chat
// @route   POST /api/chats/:chatId/participants
// @access  Private (Admin only)
export const addParticipant = async (req, res) => {
  try {
    const { chatId } = req.params;
    // Allow a few common client payload shapes:
    // - { userId: "..." }
    // - { user: "..." }
    // - { participantId: "..." }
    // - { user: { _id: "..." } }
    const rawUserId =
      req.body?.userId ??
      req.body?.user ??
      req.body?.participantId ??
      req.body?.user?._id;
    const currentUserId = req.user._id;

    if (!rawUserId) {
      return res.status(400).json({
        success: false,
        message: "Please provide user ID to add",
      });
    }

    if (!mongoose.isValidObjectId(rawUserId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
      });
    }

    const userId = rawUserId.toString();

    // Defensive re-check after normalization
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
      });
    }

    // If an old/bad document already contains invalid participant entries
    // (e.g. { role, joinedAt } without `user`), any `.save()` will fail validation.
    // Clean them up defensively before modifying the chat.
    await Chat.updateOne(
      { _id: chatId },
      {
        $pull: {
          participants: {
            $or: [{ user: { $exists: false } }, { user: null }],
          },
        },
      }
    );

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    // Only group chats can have participants added
    if (!chat.isGroup) {
      return res.status(400).json({
        success: false,
        message: "Cannot add participants to one-to-one chat",
      });
    }

    // Check if current user is admin
    if (!isAdmin(chat, currentUserId)) {
      return res.status(403).json({
        success: false,
        message: "Only admins can add participants",
      });
    }

    // Check if user to add exists
    const userToAdd = await User.findById(userId);
    if (!userToAdd) {
      return res.status(404).json({
        success: false,
        message: "User to add not found",
      });
    }

    // Check if user is already a participant
    if (isParticipant(chat, userId)) {
      return res.status(400).json({
        success: false,
        message: "User is already a participant",
      });
    }

    // Add participant using atomic update to avoid validating the entire document
    // (important if legacy data is inconsistent).
    const pushResult = await Chat.updateOne(
      { _id: chatId },
      {
        $push: {
          participants: {
            user: new mongoose.Types.ObjectId(userId),
            role: "member",
            joinedAt: new Date(),
          },
        },
      },
      { runValidators: true }
    );

    if (!pushResult.acknowledged) {
      return res.status(500).json({
        success: false,
        message: "Failed to add participant",
      });
    }

    const updatedChat = await Chat.findById(chatId).populate(
      "participants.user",
      "name avatar status isOnline"
    );

    res.status(200).json({
      success: true,
      message: "Participant added successfully",
      chat: updatedChat,
    });
  } catch (error) {
    console.error("Add participant error:", error);
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Failed to add participant",
        error: error.message,
        receivedBodyKeys: Object.keys(req.body || {}),
      });
    }
    res.status(500).json({
      success: false,
      message: "Failed to add participant",
      error: error.message,
    });
  }
};

// @desc    Remove participant from group chat
// @route   DELETE /api/chats/:chatId/participants/:userId
// @access  Private (Admin or self-removal)
export const removeParticipant = async (req, res) => {
  try {
    const { chatId, userId } = req.params;
    const currentUserId = req.user._id;

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    // Only group chats can have participants removed
    if (!chat.isGroup) {
      return res.status(400).json({
        success: false,
        message: "Cannot remove participants from one-to-one chat",
      });
    }

    // Check if user to remove is a participant
    if (!isParticipant(chat, userId)) {
      return res.status(400).json({
        success: false,
        message: "User is not a participant",
      });
    }

    // Allow self-removal or admin removal
    const isSelfRemoval = userId === currentUserId.toString();
    const isCurrentUserAdmin = isAdmin(chat, currentUserId);

    if (!isSelfRemoval && !isCurrentUserAdmin) {
      return res.status(403).json({
        success: false,
        message: "Only admins can remove other participants",
      });
    }

    // Prevent removing the last admin
    const userToRemove = chat.participants.find(
      (p) => p.user.toString() === userId
    );
    if (userToRemove.role === "admin") {
      const adminCount = chat.participants.filter((p) => p.role === "admin").length;
      if (adminCount === 1) {
        return res.status(400).json({
          success: false,
          message: "Cannot remove the last admin. Transfer admin rights first",
        });
      }
    }

    // Check if this is the last participant
    if (chat.participants.length === 1) {
      return res.status(400).json({
        success: false,
        message: "Cannot remove the last participant. Delete the chat instead",
      });
    }

    // Remove participant
    chat.participants = chat.participants.filter(
      (p) => p.user.toString() !== userId
    );

    await chat.save();

    const updatedChat = await Chat.findById(chatId).populate(
      "participants.user",
      "name avatar status isOnline"
    );

    res.status(200).json({
      success: true,
      message: isSelfRemoval
        ? "You have left the group"
        : "Participant removed successfully",
      chat: updatedChat,
    });
  } catch (error) {
    console.error("Remove participant error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to remove participant",
    });
  }
};

// @desc    Update group chat details
// @route   PUT /api/chats/:chatId
// @access  Private (Admin only)
export const updateGroupChat = async (req, res) => {
  try {
    const { chatId } = req.params;
    const { groupName, groupDescription } = req.body;
    const currentUserId = req.user._id;

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    if (!chat.isGroup) {
      return res.status(400).json({
        success: false,
        message: "Cannot update one-to-one chat details",
      });
    }

    // Check if current user is admin
    if (!isAdmin(chat, currentUserId)) {
      return res.status(403).json({
        success: false,
        message: "Only admins can update group details",
      });
    }

    // Update fields
    if (groupName && groupName.trim()) {
      if (groupName.length > 50) {
        return res.status(400).json({
          success: false,
          message: "Group name cannot exceed 50 characters",
        });
      }
      chat.groupName = groupName.trim();
    }

    if (groupDescription !== undefined) {
      if (groupDescription.length > 200) {
        return res.status(400).json({
          success: false,
          message: "Group description cannot exceed 200 characters",
        });
      }
      chat.groupDescription = groupDescription.trim();
    }

    await chat.save();

    const updatedChat = await Chat.findById(chatId).populate(
      "participants.user",
      "name avatar status isOnline"
    );

    res.status(200).json({
      success: true,
      message: "Group chat updated successfully",
      chat: updatedChat,
    });
  } catch (error) {
    console.error("Update group chat error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update group chat",
    });
  }
};

// @desc    Delete/Archive chat (soft delete)
// @route   DELETE /api/chats/:chatId
// @access  Private (Admin or one-to-one participant)
export const deleteChat = async (req, res) => {
  try {
    const { chatId } = req.params;
    const currentUserId = req.user._id;

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    // For group chats, only admins can delete
    if (chat.isGroup && !isAdmin(chat, currentUserId)) {
      return res.status(403).json({
        success: false,
        message: "Only admins can delete group chats",
      });
    }

    // For one-to-one chats, any participant can delete
    if (!chat.isGroup && !isParticipant(chat, currentUserId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    // Soft delete by setting isActive to false
    chat.isActive = false;
    await chat.save();

    res.status(200).json({
      success: true,
      message: "Chat deleted successfully",
    });
  } catch (error) {
    console.error("Delete chat error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete chat",
    });
  }
};

// @desc    Make participant admin (transfer admin rights)
// @route   PUT /api/chats/:chatId/participants/:userId/role
// @access  Private (Admin only)
export const updateParticipantRole = async (req, res) => {
  try {
    const { chatId, userId } = req.params;
    const { role } = req.body;
    const currentUserId = req.user._id;

    if (!role || !["admin", "member"].includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid role. Must be 'admin' or 'member'",
      });
    }

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found",
      });
    }

    if (!chat.isGroup) {
      return res.status(400).json({
        success: false,
        message: "Cannot change roles in one-to-one chat",
      });
    }

    // Check if current user is admin
    if (!isAdmin(chat, currentUserId)) {
      return res.status(403).json({
        success: false,
        message: "Only admins can change participant roles",
      });
    }

    // Check if user exists in chat
    const participantIndex = chat.participants.findIndex(
      (p) => p.user.toString() === userId
    );

    if (participantIndex === -1) {
      return res.status(404).json({
        success: false,
        message: "User is not a participant",
      });
    }

    // If demoting from admin, check if at least one admin will remain
    if (chat.participants[participantIndex].role === "admin" && role === "member") {
      const adminCount = chat.participants.filter((p) => p.role === "admin").length;
      if (adminCount === 1) {
        return res.status(400).json({
          success: false,
          message: "Cannot demote the last admin",
        });
      }
    }

    // Update role
    chat.participants[participantIndex].role = role;
    await chat.save();

    const updatedChat = await Chat.findById(chatId).populate(
      "participants.user",
      "name avatar status isOnline"
    );

    res.status(200).json({
      success: true,
      message: `Participant role updated to ${role}`,
      chat: updatedChat,
    });
  } catch (error) {
    console.error("Update participant role error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update participant role",
    });
  }
};
