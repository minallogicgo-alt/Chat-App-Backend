/**
 * Chat Helper Functions
 * Shared utilities for chat-related operations
 */

/**
 * Check if user is participant in a chat
 * @param {Object} chat - Chat document
 * @param {String|Object} userId - User ID or user object
 * @returns {Boolean} - Whether user is a participant
 */
export const isParticipant = (chat, userId) => {
  return chat.participants.some((p) => {
    let participantUserId;
    if (p.user) {
      if (typeof p.user === 'string') {
        participantUserId = p.user;
      } else if (p.user._id) {
        participantUserId = p.user._id.toString();
      } else {
        participantUserId = p.user.toString();
      }
    }
    return participantUserId === userId.toString();
  });
};

/**
 * Check if user is admin in a chat
 * @param {Object} chat - Chat document
 * @param {String|Object} userId - User ID or user object
 * @returns {Boolean} - Whether user is an admin
 */
export const isAdmin = (chat, userId) => {
  const participant = chat.participants.find((p) => {
    let participantUserId;
    if (p.user) {
      if (typeof p.user === 'string') {
        participantUserId = p.user;
      } else if (p.user._id) {
        participantUserId = p.user._id.toString();
      } else {
        participantUserId = p.user.toString();
      }
    }
    return participantUserId === userId.toString();
  });
  return participant && participant.role === "admin";
};

/**
 * Validate ObjectId format
 * @param {String} id - ID to validate
 * @returns {Boolean} - Whether ID is valid ObjectId
 */
export const isValidObjectId = (id) => {
  const mongoose = require('mongoose');
  return mongoose.isValidObjectId(id);
};
