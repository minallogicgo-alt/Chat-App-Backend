import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Chat from '../models/Chat.js';
import Message from '../models/Message.js';
import mongoose from 'mongoose';
import { config } from '../config/config.js';
import { cloudinary } from '../config/cloudinary.js';
import NotificationService from '../services/notificationService.js';

// Production-ready session tracking - supports multiple devices
const onlineUsers = new Map(); // userId -> Set of socketIds
const socketToUser = new Map(); // socketId -> userId
const userHeartbeats = new Map(); // userId -> last heartbeat timestamp
const socketMetadata = new Map(); // socketId -> { userAgent, ipAddress, connectedAt }

// Typing indicator tracking
const typingUsers = new Map(); // chatId -> Map of userId -> { timestamp, timeoutId }
const userTypingTimeouts = new Map(); // userId -> Map of chatId -> timeoutId

// Typing indicator constants
const TYPING_TIMEOUT = 3000; // 3 seconds timeout for typing indicator
const TYPING_DEBOUNCE = 500; // 500ms debounce for typing events

// Production-ready input validation for socket events
const validateSocketInput = (data, fieldName) => {
  const errors = [];
  
  // Check if data exists
  if (!data) {
    errors.push(`${fieldName} is required`);
  } else if (typeof data === 'string') {
    // String validation
    if (!data.trim()) {
      errors.push(`${fieldName} cannot be empty`);
    }
    if (fieldName === 'chatId' || fieldName === 'messageId') {
      if (!mongoose.Types.ObjectId.isValid(data.trim())) {
        errors.push(`${fieldName} must be a valid ObjectId`);
      }
    }
  } else if (typeof data === 'object') {
    // Object validation
    if (!data.messageId && !data.chatId) {
      errors.push('messageId or chatId is required in data object');
    }
  }
  
  return {
    isValid: errors.length === 0,
    error: errors.join(', ')
  };
};

// Room authorization middleware - ensures users can only join authorized rooms
const validateRoomAccess = async (socket, chatId, next) => {
  try {
    if (!chatId || !mongoose.Types.ObjectId.isValid(chatId)) {
      return next(new Error('Invalid chat ID'));
    }

    const chat = await Chat.findById(chatId);
    if (!chat) {
      return next(new Error('Chat not found'));
    }

    const isParticipant = chat.participants.some(
      participant => participant.user.toString() === socket.userId
    );

    if (!isParticipant) {
      return next(new Error('Access denied: Not a chat participant'));
    }

    next();
  } catch (error) {
    next(new Error('Room validation failed: ' + error.message));
  }
};

// Enhanced Socket.IO JWT Authentication Middleware
const socketAuth = async (socket, next) => {
  try {
    const token = socket.handshake.auth.token;

    if (!token) {
      return next(new Error('Authentication error: No token provided'));
    }

    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(decoded.id);

    if (!user) {
      return next(new Error('Authentication error: User not found'));
    }

    if (!user.isVerified) {
      return next(new Error('Authentication error: Email not verified'));
    }

    // Attach enhanced user data to socket
    socket.userId = user._id.toString();
    socket.user = user;
    socket.userAgent = socket.handshake.headers['user-agent'] || 'unknown';
    socket.ipAddress = socket.handshake.address || 'unknown';
    
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return next(new Error('Authentication error: Invalid token'));
    }
    if (error.name === 'TokenExpiredError') {
      return next(new Error('Authentication error: Token expired'));
    }
    next(new Error('Authentication error: ' + error.message));
  }
};

// Heartbeat monitoring for connection health
const startHeartbeatMonitoring = () => {
  setInterval(() => {
    const now = Date.now();
    const HEARTBEAT_TIMEOUT = 60000; // 60 seconds

    for (const [userId, lastHeartbeat] of userHeartbeats.entries()) {
      if (now - lastHeartbeat > HEARTBEAT_TIMEOUT) {
        // User appears to be disconnected, clean up
        cleanupStaleConnections(userId);
      }
    }
  }, 30000); // Check every 30 seconds
};

// Cleanup stale connections for a user
const cleanupStaleConnections = async (userId) => {
  try {
    const userSockets = onlineUsers.get(userId);
    if (userSockets && userSockets.size === 0) {
      onlineUsers.delete(userId);
      userHeartbeats.delete(userId);
      
      // Mark user as offline in database
      await User.findByIdAndUpdate(userId, {
        isOnline: false,
        lastSeen: new Date(),
        socketId: null
      });
      
      console.log(`User ${userId} marked as offline - no active connections`);
    }
  } catch (error) {
    console.error('Error cleaning up stale connections:', error);
  }
};

// Add socket to user's connection set
const addSocketToUser = (userId, socketId, metadata) => {
  if (!onlineUsers.has(userId)) {
    onlineUsers.set(userId, new Set());
  }
  onlineUsers.get(userId).add(socketId);
  socketToUser.set(socketId, userId);
  userHeartbeats.set(userId, Date.now());
  socketMetadata.set(socketId, metadata);
};

// Remove socket from user's connection set
const removeSocketFromUser = (socketId) => {
  const userId = socketToUser.get(socketId);
  if (userId) {
    const userSockets = onlineUsers.get(userId);
    if (userSockets) {
      userSockets.delete(socketId);
      if (userSockets.size === 0) {
        cleanupStaleConnections(userId);
        // Clear all typing timeouts when user goes completely offline
        clearUserTypingTimeouts(userId);
      }
    }
    socketToUser.delete(socketId);
    socketMetadata.delete(socketId);
  }
};

// Clear all typing timeouts for a user
const clearUserTypingTimeouts = (userId) => {
  const userTimeouts = userTypingTimeouts.get(userId);
  if (userTimeouts) {
    for (const [chatId, timeoutId] of userTimeouts.entries()) {
      clearTimeout(timeoutId);
      // Remove user from typing list for this chat
      const chatTypingUsers = typingUsers.get(chatId);
      if (chatTypingUsers) {
        chatTypingUsers.delete(userId);
        if (chatTypingUsers.size === 0) {
          typingUsers.delete(chatId);
        }
      }
    }
    userTypingTimeouts.delete(userId);
  }
};

// Clear typing timeout for a specific user in a chat
const clearTypingTimeout = (userId, chatId) => {
  const userTimeouts = userTypingTimeouts.get(userId);
  if (userTimeouts) {
    const timeoutId = userTimeouts.get(chatId);
    if (timeoutId) {
      clearTimeout(timeoutId);
      userTimeouts.delete(chatId);
      if (userTimeouts.size === 0) {
        userTypingTimeouts.delete(userId);
      }
    }
  }
};

// Set typing timeout for a user in a chat
const setTypingTimeout = (userId, chatId, io) => {
  // Clear existing timeout
  clearTypingTimeout(userId, chatId);
  
  // Set new timeout
  const timeoutId = setTimeout(() => {
    // Remove user from typing list
    const chatTypingUsers = typingUsers.get(chatId);
    if (chatTypingUsers) {
      chatTypingUsers.delete(userId);
      if (chatTypingUsers.size === 0) {
        typingUsers.delete(chatId);
      }
      
      // Broadcast typing stop to other users in the chat
      io.to(chatId).emit('typing', {
        userId,
        isTyping: false,
        chatId,
        timestamp: new Date()
      });
    }
    
    // Clear timeout from tracking
    clearTypingTimeout(userId, chatId);
  }, TYPING_TIMEOUT);
  
  // Store timeout
  if (!userTypingTimeouts.has(userId)) {
    userTypingTimeouts.set(userId, new Map());
  }
  userTypingTimeouts.get(userId).set(chatId, timeoutId);
};

// Add user to typing list for a chat
const addUserToTyping = (userId, chatId) => {
  if (!typingUsers.has(chatId)) {
    typingUsers.set(chatId, new Map());
  }
  typingUsers.get(chatId).set(userId, {
    timestamp: new Date(),
    timeoutId: null
  });
};

// Remove user from typing list for a chat
const removeUserFromTyping = (userId, chatId) => {
  const chatTypingUsers = typingUsers.get(chatId);
  if (chatTypingUsers) {
    chatTypingUsers.delete(userId);
    if (chatTypingUsers.size === 0) {
      typingUsers.delete(chatId);
    }
  }
};

// Get typing users for a chat (excluding specified user)
const getTypingUsers = (chatId, excludeUserId) => {
  const chatTypingUsers = typingUsers.get(chatId);
  if (!chatTypingUsers) {
    return [];
  }
  
  return Array.from(chatTypingUsers.keys()).filter(userId => userId !== excludeUserId);
};

// Validate socket event payloads
const validatePayload = (payload, schema) => {
  for (const [key, type] of Object.entries(schema)) {
    if (payload[key] === undefined) {
      return { valid: false, error: `Missing required field: ${key}` };
    }
    if (typeof payload[key] !== type) {
      return { valid: false, error: `Invalid type for ${key}: expected ${type}` };
    }
  }
  return { valid: true };
};

// Enhanced Socket.IO connection handler with multi-device support
const handleSocketConnections = (io) => {
  io.on('connection', (socket) => {
    const metadata = {
      userAgent: socket.userAgent,
      ipAddress: socket.ipAddress,
      connectedAt: new Date()
    };

    console.log(`User connected: ${socket.id} | UserId: ${socket.userId} | Device: ${socket.userAgent}`);

    // Add this socket to user's connection set
    addSocketToUser(socket.userId, socket.id, metadata);

    // Mark user as online and update socket info
    (async () => {
      try {
        const userSockets = onlineUsers.get(socket.userId);
        const isFirstConnection = userSockets && userSockets.size === 1;
        
        await User.findByIdAndUpdate(socket.userId, {
          isOnline: true,
          socketId: socket.id, // Keep latest socket for compatibility
          lastSeen: new Date()
        });

        // Only broadcast status change for first connection
        if (isFirstConnection) {
          // Broadcast to all connected clients
          socket.broadcast.emit('user:status', { 
            userId: socket.userId, 
            isOnline: true,
            connectedAt: new Date()
          });
          
          // Also emit current online users list to all clients
          const currentOnlineUsers = Array.from(onlineUsers.keys());
          io.emit('online-users', { 
            users: currentOnlineUsers,
            timestamp: new Date()
          });
          
          console.log(`✅ User ${socket.userId} is now online (first connection)`);
        } else {
          console.log(`📱 User ${socket.userId} connected (additional device)`);
        }

        // Send current online users list to newly connected user
        const onlineUserIds = Array.from(onlineUsers.keys());
        socket.emit('online-users', { users: onlineUserIds });
        
      } catch (error) {
        console.error('Error updating user online status:', error);
      }
    })();

    // Heartbeat handling
    socket.on('heartbeat', () => {
      userHeartbeats.set(socket.userId, Date.now());
      socket.emit('heartbeat-ack');
    });

    // Enhanced typing with debounce, timeout, and proper validation
    let typingDebounceTimeout = null;
    
    socket.on('typing-start', async (data) => {
      try {
        const validation = validatePayload(data, {
          chatId: 'string'
        });
        
        if (!validation.valid) {
          return socket.emit('error', { message: validation.error });
        }

        const { chatId } = data;

        // Clear existing debounce timeout
        if (typingDebounceTimeout) {
          clearTimeout(typingDebounceTimeout);
        }

        // Set debounce timeout
        typingDebounceTimeout = setTimeout(async () => {
          try {
            // Validate room access
            const chat = await Chat.findById(chatId);
            if (!chat) {
              return socket.emit('error', { message: 'Chat not found' });
            }

            const isParticipant = chat.participants.some(
              participant => participant.user.toString() === socket.userId
            );

            if (!isParticipant) {
              return socket.emit('error', { message: 'Access denied' });
            }

            // Add user to typing list
            addUserToTyping(socket.userId, chatId);
            
            // Set typing timeout
            setTypingTimeout(socket.userId, chatId, io);

            // Broadcast typing start to other users in the chat
            socket.to(chatId).emit('typing', {
              userId: socket.userId,
              isTyping: true,
              chatId,
              timestamp: new Date()
            });

          } catch (error) {
            console.error('Error in typing-start event:', error);
            socket.emit('error', { message: 'Failed to process typing start event' });
          }
        }, TYPING_DEBOUNCE);

      } catch (error) {
        console.error('Error in typing-start event:', error);
        socket.emit('error', { message: 'Failed to process typing start event' });
      }
    });

    socket.on('typing-stop', async (data) => {
      try {
        const validation = validatePayload(data, {
          chatId: 'string'
        });
        
        if (!validation.valid) {
          return socket.emit('error', { message: validation.error });
        }

        const { chatId } = data;

        // Clear debounce timeout
        if (typingDebounceTimeout) {
          clearTimeout(typingDebounceTimeout);
          typingDebounceTimeout = null;
        }

        // Validate room access
        const chat = await Chat.findById(chatId);
        if (!chat) {
          return socket.emit('error', { message: 'Chat not found' });
        }

        const isParticipant = chat.participants.some(
          participant => participant.user.toString() === socket.userId
        );

        if (!isParticipant) {
          return socket.emit('error', { message: 'Access denied' });
        }

        // Remove user from typing list
        removeUserFromTyping(socket.userId, chatId);
        
        // Clear typing timeout
        clearTypingTimeout(socket.userId, chatId);

        // Broadcast typing stop to other users in the chat
        socket.to(chatId).emit('typing', {
          userId: socket.userId,
          isTyping: false,
          chatId,
          timestamp: new Date()
        });

      } catch (error) {
        console.error('Error in typing-stop event:', error);
        socket.emit('error', { message: 'Failed to process typing stop event' });
      }
    });

    // Get current typing users in a chat
    socket.on('get-typing-users', async (data, callback) => {
      try {
        const validation = validatePayload(data, {
          chatId: 'string'
        });
        
        if (!validation.valid) {
          return callback?.({ success: false, message: validation.error });
        }

        const { chatId } = data;

        // Validate room access
        const chat = await Chat.findById(chatId);
        if (!chat) {
          return callback?.({ success: false, message: 'Chat not found' });
        }

        const isParticipant = chat.participants.some(
          participant => participant.user.toString() === socket.userId
        );

        if (!isParticipant) {
          return callback?.({ success: false, message: 'Access denied' });
        }

        // Get typing users (excluding current user)
        const typingUserIds = getTypingUsers(chatId, socket.userId);
        
        // Get user details for typing users
        const typingUsersDetails = await User.find({
          _id: { $in: typingUserIds }
        }).select('name avatar');

        callback?.({ 
          success: true, 
          typingUsers: typingUsersDetails,
          count: typingUsersDetails.length
        });

      } catch (error) {
        console.error('Error in get-typing-users event:', error);
        callback?.({ success: false, message: 'Failed to get typing users' });
      }
    });

    // Legacy typing event for backward compatibility
    socket.on('typing', async (data) => {
      try {
        const validation = validatePayload(data, {
          chatId: 'string',
          isTyping: 'boolean'
        });
        
        if (!validation.valid) {
          return socket.emit('error', { message: validation.error });
        }

        const { chatId, isTyping } = data;

        // Validate room access
        const chat = await Chat.findById(chatId);
        if (!chat) {
          return socket.emit('error', { message: 'Chat not found' });
        }

        const isParticipant = chat.participants.some(
          participant => participant.user.toString() === socket.userId
        );

        if (!isParticipant) {
          return socket.emit('error', { message: 'Access denied' });
        }

        if (isTyping) {
          // Add user to typing list and set timeout
          addUserToTyping(socket.userId, chatId);
          setTypingTimeout(socket.userId, chatId, io);
        } else {
          // Remove user from typing list and clear timeout
          removeUserFromTyping(socket.userId, chatId);
          clearTypingTimeout(socket.userId, chatId);
        }

        // Broadcast to other users in the chat
        socket.to(chatId).emit('typing', {
          userId: socket.userId,
          isTyping,
          chatId,
          timestamp: new Date()
        });

      } catch (error) {
        console.error('Error in typing event:', error);
        socket.emit('error', { message: 'Failed to process typing event' });
      }
    });

    // Send message event for real-time messaging
    socket.on('send-message', async (data, callback) => {
      console.log('=== SEND-MESSAGE EVENT TRIGGERED ===');
      console.log('User ID:', socket.userId);
      console.log('Data received:', data);
      
      try {
        const validation = validatePayload(data, {
          chatId: 'string',
          content: 'string'
        });
        
        if (!validation.valid) {
          return callback?.({ success: false, message: validation.error });
        }

        const { chatId, content, messageType = 'text', fileData, filename, size, mimetype, replyTo } = data;

        // Validate room access
        const chat = await Chat.findById(chatId);
        if (!chat) {
          return callback?.({ success: false, message: 'Chat not found' });
        }

        const isParticipant = chat.participants.some(
          participant => {
            const participantUserId = participant.user?._id?.toString() || participant.user?.toString();
            return participantUserId === socket.userId;
          }
        );

        if (!isParticipant) {
          return callback?.({ success: false, message: 'Access denied: Not a chat participant' });
        }

        let media = null;
        
        // Handle file upload via socket
        if (fileData && filename) {
          try {
            console.log('=== CLOUDINARY UPLOAD START ===');
            console.log('Filename:', filename);
            console.log('MIME type:', mimetype);
            console.log('File size:', size);
            console.log('FileData length:', fileData.length);
            
            // Validate base64 data
            if (!fileData.includes(',')) {
              throw new Error('Invalid base64 format - missing comma separator');
            }
            
            const base64Data = fileData.split(',')[1];
            if (!base64Data) {
              throw new Error('Invalid base64 format - no data after comma');
            }
            
            // Convert base64 to buffer and upload to Cloudinary
            const buffer = Buffer.from(base64Data, 'base64');
            console.log('Buffer created, size:', buffer.length);
            
            if (buffer.length === 0) {
              throw new Error('Buffer is empty - base64 conversion failed');
            }
            
            // Check Cloudinary config
            console.log('Cloudinary config:', {
              cloud_name: process.env.CLOUDINARY_CLOUD_NAME ? 'configured' : 'missing',
              api_key: process.env.CLOUDINARY_API_KEY ? 'configured' : 'missing',
              api_secret: process.env.CLOUDINARY_API_SECRET ? 'configured' : 'missing'
            });
            
            // Use Cloudinary upload
            const safeName = filename
              .replace(/\.[^/.]+$/, '')
              .replace(/[^a-zA-Z0-9_-]/g, '_')
              .replace(/_+/g, '_')
              .replace(/^_+|_+$/g, '');

            // Determine correct resource_type and format based on mimetype
            const isRaw = mimetype === 'application/pdf' || mimetype.includes('word') || mimetype.includes('document') || mimetype.includes('text');
            const isVideo = mimetype.startsWith('video/');
            const isAudio = mimetype.startsWith('audio/');
            const determinedResourceType = isRaw ? 'raw' : (isVideo || isAudio ? 'video' : 'auto');

            const uploadOptions = {
              resource_type: determinedResourceType,
              folder: 'chat-app/media',
              public_id: `${Date.now()}-${safeName}`
            };

            // Only add format for non-raw files to prevent Cloudinary 'Invalid image file' error
            if (!isRaw) {
              uploadOptions.format = filename.split('.').pop();
            }

            const result = await new Promise((resolve, reject) => {
              cloudinary.uploader.upload_stream(
                uploadOptions,
                (error, result) => {
                  if (error) {
                    console.error('Cloudinary upload error:', error);
                    reject(error);
                  } else {
                    console.log('Cloudinary upload success:', result);
                    resolve(result);
                  }
                }
              ).end(buffer);
            });

            // Create media object with proper structure
            media = {
              url: result.secure_url,
              originalname: filename,
              filename: result.public_id,
              mimetype: mimetype || 'application/octet-stream',
              size: size || buffer.length,
              resource_type: result.resource_type
            };

            console.log('=== CLOUDINARY UPLOAD SUCCESS ===');
            console.log('File uploaded via socket:', media);

          } catch (uploadError) {
            console.error('=== CLOUDINARY UPLOAD FAILED ===');
            console.error('File upload error:', uploadError);
            console.error('Error details:', uploadError.message);
            console.error('Error stack:', uploadError.stack);
            
            // Fallback: try to save without Cloudinary (for debugging)
            try {
              console.log('=== FALLBACK: Saving without Cloudinary ===');
              
              // Create a basic media object without Cloudinary URL
              media = {
                url: null, // No URL - will be handled differently
                originalname: filename,
                filename: `temp-${Date.now()}`,
                mimetype: mimetype || 'application/octet-stream',
                size: size || 0,
                resource_type: 'raw',
                error: 'Cloudinary upload failed'
              };
              
              console.log('Fallback media object created:', media);
              
            } catch (fallbackError) {
              console.error('Fallback also failed:', fallbackError);
              return callback?.({ success: false, message: 'File upload failed: ' + uploadError.message });
            }
          }
        }

        // Create message
        const message = await Message.create({
          sender: socket.userId,
          chat: chatId,
          content: content.trim(),
          messageType,
          media,
          replyTo: replyTo || undefined,
        });

        // Update chat's last message
        chat.lastMessage = message._id;

        // Increment unread count for all participants except sender
        chat.participants.forEach((participant) => {
          if (participant.user.toString() !== socket.userId) {
            chat.incrementUnreadCount(participant.user);
          }
        });

        await chat.save();

        // Populate sender info
        const populatedMessage = await Message.findById(message._id)
          .populate('sender', 'name avatar')
          .populate({
            path: 'replyTo',
            populate: { path: 'sender', select: 'name avatar' }
          })
          .lean();

        // Broadcast to all other clients in the chat room EXCEPT sender's current socket
        socket.to(chatId).emit('new-message', {
          chatId,
          message: populatedMessage,
        });

     console.log(`Message sent via socket to chat ${chatId}:`, populatedMessage.content);

        // Send push notifications to participants not currently in the room
        console.log('[Socket] Attempting push notifications, participants:', chat.participants.length);
        try {
          // Get all socket IDs currently in this chat room
          const roomSockets = io.sockets.adapter.rooms.get(chatId) || new Set();
          
          const participantIds = chat.participants
            .filter((p) => {
              const participantUserId = p.user?._id?.toString() || p.user?.toString();
              
              // Don't send to sender
              if (participantUserId === socket.userId) return false;

              // Check if user is already in the chat room with any of their devices/tabs
              const userSockets = onlineUsers.get(participantUserId);
              if (userSockets) {
                const isAnySocketInRoom = Array.from(userSockets).some(sId => roomSockets.has(sId));
                if (isAnySocketInRoom) {
                  console.log(`[Socket] User ${participantUserId} is already in the chat room, skipping push notification`);
                  return false;
                }
              }
              
              return true;
            })
            .map((p) => p.user?._id || p.user);

          console.log('[Socket] Sending to participant IDs who are not in room:', participantIds);

          for (const participantId of participantIds) {
            await NotificationService.sendChatMessageNotification(
              socket.userId,
              participantId,
              populatedMessage,
              chatId
            );
          }
        } catch (notificationError) {
          console.error('[Socket] Error sending push notifications:', notificationError);
          // Don't fail message sending if notification fails
        }

        callback?.({ 
          success: true, 
          message: 'Message sent successfully',
          data: populatedMessage
        });
      } catch (error) {
        console.error('Error in send-message event:', error);
        callback?.({ success: false, message: 'Failed to send message' });
      }
    });

    // Enhanced join-chat with authorization and validation
    socket.on('join-chat', async (chatId, callback) => {
      try {
        const validation = validatePayload({ chatId }, { chatId: 'string' });
        if (!validation.valid) {
          return callback?.({ success: false, message: validation.error });
        }

        // Validate room access
        const chat = await Chat.findById(chatId);
        if (!chat) {
          return callback?.({ success: false, message: 'Chat not found' });
        }

        const isParticipant = chat.participants.some(
          participant => {
            const participantUserId = participant.user?._id?.toString() || participant.user?.toString();
            return participantUserId === socket.userId;
          }
        );

        if (!isParticipant) {
          console.log(`Access denied for user ${socket.userId}. Chat participants:`, chat.participants.map(p => p.user?._id || p.user));
          return callback?.({ success: false, message: 'Access denied: Not a chat participant' });
        }

        socket.join(chatId);
        console.log(`User ${socket.userId} joined chat ${chatId}`);
        console.log('Socket rooms after join:', Array.from(socket.rooms));
        console.log('All socket rooms:', io.sockets.adapter.rooms);
        
        callback?.({ success: true, message: 'Joined chat successfully' });
        
        // Notify other participants
        socket.to(chatId).emit('user-joined-chat', {
          userId: socket.userId,
          chatId,
          timestamp: new Date()
        });
      } catch (error) {
        console.error('Error joining chat:', error);
        callback?.({ success: false, message: 'Failed to join chat' });
      }
    });

    // Enhanced leave-chat
    socket.on('leave-chat', (chatId, callback) => {
      try {
        const validation = validateSocketInput(chatId, 'chatId');
        if (!validation.isValid) {
          return callback?.({ success: false, message: validation.error });
        }

        socket.leave(chatId);
        console.log(`User ${socket.userId} left chat ${chatId}`);
        
        callback?.({ success: true, message: 'Left chat successfully' });
        
        // Notify other participants
        socket.to(chatId).emit('user-left-chat', {
          userId: socket.userId,
          chatId,
          timestamp: new Date()
        });
      } catch (error) {
        console.error('Error leaving chat:', error);
        callback?.({ success: false, message: 'Failed to leave chat' });
      }
    });

    // Message received acknowledgment - CRITICAL for proper status flow
    socket.on('message-received', async (data, callback) => {
      try {
        console.log('=== MESSAGE RECEIVED ACK START ===');
        console.log('User ID:', socket.userId);
        console.log('Data received:', data);
        
        const { messageId } = data;
        const validation = validateSocketInput(messageId, 'messageId');
        if (!validation.isValid) {
          console.log('Validation failed:', validation.error);
          return callback?.({ success: false, message: validation.error });
        }

        const message = await Message.findById(messageId);
        if (!message) {
          console.log('Message not found:', messageId);
          return callback?.({ success: false, message: 'Message not found' });
        }

        console.log('Message found:', { id: message._id, status: message.status, sender: message.sender });
        console.log('Current user socket.userId:', socket.userId);

        // Don't acknowledge sender's own message
        if (message.sender.toString() === socket.userId) {
          console.log('User trying to acknowledge own message - blocked');
          return callback?.({ success: false, message: 'Cannot acknowledge your own message' });
        }

        // Check if user is participant
        const chat = await Chat.findById(message.chat);
        const isParticipant = chat.participants.some(
          participant => {
            const participantUserId = participant.user?._id?.toString() || participant.user?.toString();
            return participantUserId === socket.userId;
          }
        );

        if (!isParticipant) {
          console.log('User not participant in chat');
          return callback?.({ success: false, message: 'Access denied: Not a chat participant' });
        }

        console.log('Current deliveredTo array:', message.deliveredTo);
        // Check if already delivered to this user
        const alreadyDelivered = message.deliveredTo.some(
          delivery => delivery.user.toString() === socket.userId
        );

        console.log('Already delivered?', alreadyDelivered);

        if (!alreadyDelivered) {
          console.log('Adding user to deliveredTo array');
          message.deliveredTo.push({ user: socket.userId });
          
          // Update status if all non-sender participants have received it
          const chatWithParticipants = await Chat.findById(message.chat).populate('participants.user');
          const nonSenderParticipants = chatWithParticipants.participants.filter(
            p => p.user._id.toString() !== message.sender.toString()
          );
          
          console.log('Non-sender participants:', nonSenderParticipants.length);
          console.log('Delivered count:', message.deliveredTo.length);
          
          if (message.deliveredTo.length >= nonSenderParticipants.length) {
            message.status = 'delivered';
            console.log('Message status updated to: delivered');
          }
          
          await message.save();
          console.log('Message saved with new status');

          // Emit status update to sender
          console.log('Emitting status update to room');
          socket.to(message.chat.toString()).emit('message-status', {
            messageId: message._id,
            status: 'delivered',
            userId: socket.userId,
            chatId: message.chat
          });
        } else {
          console.log('Message already delivered to this user');
        }

        console.log('=== MESSAGE RECEIVED ACK END ===');
        callback?.({ success: true, message: 'Message receipt acknowledged' });
      } catch (error) {
        console.error('Error acknowledging message receipt:', error);
        callback?.({ success: false, message: 'Failed to acknowledge message' });
      }
    });

    // Message status updates
    socket.on('mark-message-delivered', async (data, callback) => {
      try {
        const { messageId } = data;
        const validation = validateSocketInput(messageId, 'messageId');
        if (!validation.isValid) {
          return callback?.({ success: false, message: validation.error });
        }

        const message = await Message.findById(messageId);
        if (!message) {
          return callback?.({ success: false, message: 'Message not found' });
        }

        // Check if user is participant
        const chat = await Chat.findById(message.chat);
        const isParticipant = chat.participants.some(
          participant => {
            const participantUserId = participant.user?._id?.toString() || participant.user?.toString();
            return participantUserId === socket.userId;
          }
        );

        if (!isParticipant) {
          return callback?.({ success: false, message: 'Access denied: Not a chat participant' });
        }

        // Don't mark sender's own message
        if (message.sender.toString() === socket.userId) {
          return callback?.({ success: false, message: 'Cannot mark your own message as delivered' });
        }

        // Check if already delivered
        const alreadyDelivered = message.deliveredTo.some(
          delivery => delivery.user.toString() === socket.userId
        );

        if (!alreadyDelivered) {
          message.deliveredTo.push({ user: socket.userId });
          
          // Update status if all participants received it
          const chatWithParticipants = await Chat.findById(message.chat).populate('participants.user');
          const nonSenderParticipants = chatWithParticipants.participants.filter(
            p => p.user._id.toString() !== message.sender.toString()
          );
          
          if (message.deliveredTo.length >= nonSenderParticipants.length) {
            message.status = 'delivered';
          }
          
          await message.save();

          // Emit status update
          socket.to(message.chat.toString()).emit('message-status', {
            messageId: message._id,
            status: 'delivered',
            userId: socket.userId,
            chatId: message.chat
          });
        }

        callback?.({ success: true, message: 'Message marked as delivered' });
      } catch (error) {
        console.error('Error marking message as delivered:', error);
        callback?.({ success: false, message: 'Failed to mark message as delivered' });
      }
    });

    socket.on('mark-message-seen', async (data, callback) => {
      try {
        const { messageId } = data;
        const validation = validateSocketInput(messageId, 'messageId');
        if (!validation.isValid) {
          return callback?.({ success: false, message: validation.error });
        }

        const message = await Message.findById(messageId);
        if (!message) {
          return callback?.({ success: false, message: 'Message not found' });
        }

        // Check if user is participant
        const chat = await Chat.findById(message.chat);
        const isParticipant = chat.participants.some(
          participant => {
            const participantUserId = participant.user?._id?.toString() || participant.user?.toString();
            return participantUserId === socket.userId;
          }
        );

        if (!isParticipant) {
          return callback?.({ success: false, message: 'Access denied: Not a chat participant' });
        }

        // Don't mark sender's own message
        if (message.sender.toString() === socket.userId) {
          return callback?.({ success: false, message: 'Cannot mark your own message as seen' });
        }

        // Check if already seen
        const alreadySeen = message.seenBy.some(
          seen => seen.user.toString() === socket.userId
        );

        if (!alreadySeen) {
          message.seenBy.push({ user: socket.userId, seenAt: new Date() });
          
          // Update status if all participants saw it
          const chatWithParticipants = await Chat.findById(message.chat).populate('participants.user');
          const nonSenderParticipants = chatWithParticipants.participants.filter(
            p => p.user._id.toString() !== message.sender.toString()
          );
          
          if (message.seenBy.length >= nonSenderParticipants.length) {
            message.status = 'seen';
          }
          
          await message.save();

          // Emit status update to sender
          socket.to(message.chat.toString()).emit('message-status', {
            messageId: message._id,
            status: 'seen',
            userId: socket.userId,
            chatId: message.chat
          });
        }

        callback?.({ success: true, message: 'Message marked as seen' });
      } catch (error) {
        console.error('Error marking message as seen:', error);
        callback?.({ success: false, message: 'Failed to mark message as seen' });
      }
    });

    // Get user's active devices
    socket.on('get-active-devices', async (callback) => {
      try {
        const userSockets = onlineUsers.get(socket.userId) || new Set();
        const devices = [];
        
        for (const socketId of userSockets) {
          const metadata = socketMetadata.get(socketId);
          if (metadata) {
            devices.push({
              socketId,
              userAgent: metadata.userAgent,
              ipAddress: metadata.ipAddress,
              connectedAt: metadata.connectedAt
            });
          }
        }
        
        callback?.({ success: true, devices });
      } catch (error) {
        callback?.({ success: false, message: 'Failed to get devices' });
      }
    });

    // Message reaction events
    socket.on('message:reaction', async (data) => {
      try {
        const { messageId, emoji, userId, chatId, reactions } = data;
        
        // Broadcast to all users in the chat room (including sender to sync other tabs)
        io.to(chatId).emit('message:reaction:update', {
          messageId,
          reactions,
          userId,
          emoji,
          timestamp: new Date()
        });
      } catch (error) {
        console.error('Error in message:reaction event:', error);
      }
    });

    socket.on('message:reaction:remove', async (data) => {
      try {
        const { messageId, emoji, userId, chatId, reactions } = data;
        
        // Broadcast to all users in the chat room
        io.to(chatId).emit('message:reaction:update', {
          messageId,
          reactions,
          userId,
          emoji,
          type: 'remove',
          timestamp: new Date()
        });
      } catch (error) {
        console.error('Error in message:reaction:remove event:', error);
      }
    });

    // Enhanced disconnect handling with proper cleanup
    socket.on('disconnect', async (reason) => {
      console.log(`User disconnected: ${socket.id} | UserId: ${socket.userId} | Reason: ${reason}`);
      
      if (socket.userId) {
        // Remove this specific socket
        removeSocketFromUser(socket.id);

        try {
          // Check if user has any remaining connections
          const remainingSockets = onlineUsers.get(socket.userId);
          const isCompletelyOffline = !remainingSockets || remainingSockets.size === 0;

          if (isCompletelyOffline) {
            await User.findByIdAndUpdate(socket.userId, {
              isOnline: false,
              lastSeen: new Date(),
              socketId: null
            });

            // Broadcast to all connected clients
            socket.broadcast.emit('user:status', { 
              userId: socket.userId, 
              isOnline: false,
              lastSeen: new Date(),
              reason: reason
            });
            
            // Also emit updated online users list to all clients
            const currentOnlineUsers = Array.from(onlineUsers.keys());
            io.emit('online-users', { 
              users: currentOnlineUsers,
              timestamp: new Date()
            });
            
            console.log(`🔴 User ${socket.userId} is now offline (reason: ${reason})`);
          } else {
            console.log(`📱 User ${socket.userId} still has ${remainingSockets.size} active connections`);
          }
        } catch (error) {
          console.error('Error updating user offline status:', error);
        }
      }
    });

    // Enhanced error handling
    socket.on('error', (error) => {
      console.error(`Socket error for ${socket.id}:`, error);
    });
  });
};

// Initialize Socket.IO with production-grade configuration
const initializeSocket = (server) => {
  try {
    const io = new Server(server, {
      cors: {
        origin: [
          'http://localhost:3000',
          'http://localhost:5500',
          'http://127.0.0.1:5500',
          'http://localhost:8080',
          'http://127.0.0.1:8080',
          'http://localhost:5173',
          'http://127.0.0.1:5173'
        ],
        methods: ['GET', 'POST'],
        credentials: true
      },
      transports: ['websocket', 'polling'],
      pingTimeout: 60000,
      pingInterval: 25000,
      upgradeTimeout: 30000,
      maxHttpBufferSize: 1e8 // 100 MB
    });

    // Initialize online users from database on server start
    const initializeOnlineStatus = async () => {
      try {
        // Reset all users to offline on server start
        await User.updateMany(
          { isOnline: true },
          { isOnline: false, lastSeen: new Date() }
        );
        console.log('✅ Reset all users to offline status on server start');
      } catch (error) {
        console.error('Error resetting user status:', error);
      }
    };

    // Call initialization
    initializeOnlineStatus();

    // Apply authentication middleware
    io.use(socketAuth);

    // Handle connections
    handleSocketConnections(io);

    // Start heartbeat monitoring
    startHeartbeatMonitoring();

    // Graceful shutdown handling
    process.on('SIGTERM', () => {
      console.log('SIGTERM received, closing Socket.IO server...');
      io.close(() => {
        console.log('Socket.IO server closed');
      });
    });

    // Socket.IO server monitoring
    io.engine.on('connection_error', (err) => {
      console.error('Socket.IO connection error:', err);
    });

    console.log('Socket.IO server initialized successfully');
    return io;
  } catch (error) {
    console.error('Failed to initialize Socket.IO:', error);
    throw error;
  }
};

export { 
  initializeSocket, 
  onlineUsers, 
  socketToUser, 
  addSocketToUser, 
  removeSocketFromUser,
  typingUsers,
  getTypingUsers,
  clearUserTypingTimeouts
};

// Utility functions for external use
export const getUserSocketCount = (userId) => {
  const userSockets = onlineUsers.get(userId);
  return userSockets ? userSockets.size : 0;
};

export const isUserOnline = (userId) => {
  return onlineUsers.has(userId) && onlineUsers.get(userId).size > 0;
};

export const getTotalOnlineUsers = () => {
  return onlineUsers.size;
};

export const getOnlineUsersList = () => {
  return Array.from(onlineUsers.keys());
};

// Health check function
export const getSocketHealthStats = () => {
  return {
    totalOnlineUsers: onlineUsers.size,
    totalConnections: socketToUser.size,
    usersWithMultipleConnections: Array.from(onlineUsers.entries())
      .filter(([_, sockets]) => sockets.size > 1)
      .length,
    timestamp: new Date().toISOString()
  };
};
