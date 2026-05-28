import User from '../models/User.js';
import { sendPushNotification, sendMulticastNotification } from '../config/firebase.js';

class NotificationService {
  // Send notification to a specific user
  static async sendToUser(userId, notification, data = {}) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        console.log(`User not found: ${userId}`);
        return { success: false, error: 'User not found' };
      }

      const activeTokens = user.getActiveFCMTokens();
      
      if (activeTokens.length === 0) {
        console.log(`No active FCM tokens for user: ${userId}`);
        return { success: false, error: 'No active tokens' };
      }

      // Extract unique tokens
      const tokens = [...new Set(activeTokens.map(tokenObj => tokenObj.token))];

      // Send to all tokens
      const result = await sendMulticastNotification(tokens, notification, data);

      // Handle invalid tokens
      if (result.success && result.failureCount > 0) {
        await this.cleanupInvalidTokens(user, result.results, tokens);
      }

      return {
        success: true,
        successCount: result.successCount,
        failureCount: result.failureCount,
        totalTokens: tokens.length
      };
    } catch (error) {
      console.error('Error sending notification to user:', error);
      return { success: false, error: error.message };
    }
  }

  // Send notification to multiple users
  static async sendToMultipleUsers(userIds, notification, data = {}) {
    try {
      const users = await User.find({ _id: { $in: userIds } });
      
      const allTokens = [];
      const userTokenMap = new Map();

      for (const user of users) {
        const activeTokens = user.getActiveFCMTokens();
        for (const tokenObj of activeTokens) {
          allTokens.push(tokenObj.token);
          userTokenMap.set(tokenObj.token, user._id);
        }
      }

      if (allTokens.length === 0) {
        return { success: false, error: 'No active tokens found' };
      }

      // Ensure tokens are unique
      const uniqueTokens = [...new Set(allTokens)];

      const result = await sendMulticastNotification(uniqueTokens, notification, data);

      // Handle invalid tokens
      if (result.success && result.failureCount > 0) {
        await this.cleanupInvalidTokensForMultipleUsers(userTokenMap, result.results, allTokens);
      }

      return {
        success: true,
        successCount: result.successCount,
        failureCount: result.failureCount,
        totalTokens: allTokens.length
      };
    } catch (error) {
      console.error('Error sending notification to multiple users:', error);
      return { success: false, error: error.message };
    }
  }

  // Send chat message notification
  static async sendChatMessageNotification(senderId, receiverId, message, chatId) {
    try {
      console.log('[NotificationService] Sending chat message notification...');
      console.log('[NotificationService] Sender:', senderId, 'Receiver:', receiverId, 'Chat:', chatId);
      
      // Don't send notification to sender
      if (senderId.toString() === receiverId.toString()) {
        console.log('[NotificationService] Skipping - sender is receiver');
        return { success: false, error: 'Cannot send notification to sender' };
      }

      const [sender, receiver] = await Promise.all([
        User.findById(senderId).select('name avatar'),
        User.findById(receiverId)
      ]);

      if (!sender || !receiver) {
        console.warn('[NotificationService] Sender or receiver not found');
        return { success: false, error: 'Sender or receiver not found' };
      }

      // Check if receiver is online (optional optimization)
      // Temporarily disabled for testing push notifications
      // if (receiver.isOnline) {
      //   console.log(`[NotificationService] User ${receiverId} is online, skipping notification`);
      //   return { success: false, error: 'User is online' };
      // }

      const activeTokens = receiver.getActiveFCMTokens();
      console.log(`[NotificationService] Receiver ${receiverId} has ${activeTokens.length} active FCM token(s)`);
      console.log(`[NotificationService] Tokens found for user ${receiverId}:`, activeTokens.map(t => t.token.substring(0, 20) + '...'));
      
      if (activeTokens.length === 0) {
        console.log(`No active FCM tokens for receiver: ${receiverId}`);
        return { success: false, error: 'No active tokens' };
      }

      // Prepare notification content
      let notificationBody = '';
      if (message.messageType === 'text') {
        notificationBody = message.content;
      } else if (message.messageType === 'image') {
        notificationBody = '📷 Image';
      } else if (message.messageType === 'video') {
        notificationBody = '🎥 Video';
      } else if (message.messageType === 'pdf') {
        notificationBody = '📄 PDF Document';
      } else {
        notificationBody = '📎 File';
      }

      const notification = {
        title: sender.name,
        body: notificationBody,
        icon: sender.avatar || '/favicon.ico'
      };

      const data = {
        type: 'chat_message',
        chatId: chatId.toString(),
        senderId: senderId.toString(),
        receiverId: receiverId.toString(),
        messageId: message._id.toString(),
        messageType: message.messageType
      };

      const tokens = [...new Set(activeTokens.map(tokenObj => tokenObj.token))];
      console.log('[NotificationService] Sending multicast to', tokens.length, 'unique tokens');
      
      const result = await sendMulticastNotification(tokens, notification, data);
      console.log('[NotificationService] Multicast result:', {
        success: result.success,
        successCount: result.successCount,
        failureCount: result.failureCount
      });

      // Handle invalid tokens
      if (result.success && result.failureCount > 0) {
        await this.cleanupInvalidTokens(receiver, result.results, tokens);
      }

      return {
        success: true,
        successCount: result.successCount,
        failureCount: result.failureCount,
        totalTokens: tokens.length
      };
    } catch (error) {
      console.error('[NotificationService] Error sending chat message notification:', error);
      console.error('[NotificationService] Error stack:', error.stack);
      return { success: false, error: error.message };
    }
  }

  // Clean up invalid tokens
  static async cleanupInvalidTokens(user, results, tokens) {
    const invalidTokens = [];
    
    results.forEach((result, index) => {
      if (!result.success && 
          (result.error?.includes('not-registered') || 
           result.error?.includes('invalid-token'))) {
        invalidTokens.push(tokens[index]);
      }
    });

    if (invalidTokens.length > 0) {
      console.log(`Cleaning up ${invalidTokens.length} invalid tokens for user ${user._id}`);
      
      // Remove invalid tokens from user document
      user.fcmTokens = user.fcmTokens.filter(
        tokenObj => !invalidTokens.includes(tokenObj.token)
      );
      
      await user.save();
    }
  }

  // Clean up invalid tokens for multiple users
  static async cleanupInvalidTokensForMultipleUsers(userTokenMap, results, tokens) {
    const invalidTokensByUser = new Map();
    
    results.forEach((result, index) => {
      if (!result.success && 
          (result.error?.includes('not-registered') || 
           result.error?.includes('invalid-token'))) {
        const token = tokens[index];
        const userId = userTokenMap.get(token);
        
        if (userId) {
          if (!invalidTokensByUser.has(userId)) {
            invalidTokensByUser.set(userId, []);
          }
          invalidTokensByUser.get(userId).push(token);
        }
      }
    });

    // Update each user with invalid tokens
    for (const [userId, invalidTokens] of invalidTokensByUser) {
      console.log(`Cleaning up ${invalidTokens.length} invalid tokens for user ${userId}`);
      
      await User.findByIdAndUpdate(userId, {
        $pull: {
          fcmTokens: { token: { $in: invalidTokens } }
        }
      });
    }
  }

  // Add FCM token to user
  static async addFCMToken(userId, token, deviceInfo = {}) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        return { success: false, error: 'User not found' };
      }

      // Check if token already exists
      const existingToken = user.fcmTokens.find(t => t.token === token);
      if (existingToken) {
        // Just update the lastUsed time
        await User.findOneAndUpdate(
          { _id: userId, 'fcmTokens.token': token },
          { 
            $set: { 
              'fcmTokens.$.lastUsed': new Date(),
              'fcmTokens.$.isActive': true,
              'fcmTokens.$.deviceInfo': deviceInfo
            }
          }
        );
      } else {
        // Add new token using atomic operation to avoid VersionError
        await User.findByIdAndUpdate(
          userId,
          { 
            $push: { 
              fcmTokens: {
                $each: [{ token, deviceInfo, lastUsed: new Date(), isActive: true }],
                $slice: -5 // Keep only last 5 tokens
              }
            }
          },
          { new: true }
        );
      }

      console.log(`[NotificationService] FCM token added/updated for user ${userId}`);
      return { success: true };
    } catch (error) {
      console.error('[NotificationService] Error adding FCM token:', error);
      return { success: false, error: error.message };
    }
  }

  // Remove FCM token from user
  static async removeFCMToken(userId, token) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        return { success: false, error: 'User not found' };
      }

      user.removeFCMToken(token);
      await user.save();

      return { success: true };
    } catch (error) {
      console.error('Error removing FCM token:', error);
      return { success: false, error: error.message };
    }
  }

  // Update token activity
  static async updateTokenActivity(userId, token) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        return { success: false, error: 'User not found' };
      }

      user.updateTokenActivity(token);
      await user.save();

      return { success: true };
    } catch (error) {
      console.error('Error updating token activity:', error);
      return { success: false, error: error.message };
    }
  }

  // Get user's active tokens
  static async getUserTokens(userId) {
    try {
      const user = await User.findById(userId);
      if (!user) {
        return { success: false, error: 'User not found' };
      }

      const activeTokens = user.getActiveFCMTokens();
      return { success: true, tokens: activeTokens };
    } catch (error) {
      console.error('Error getting user tokens:', error);
      return { success: false, error: error.message };
    }
  }
}

export default NotificationService;
