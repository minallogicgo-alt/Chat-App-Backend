import admin from 'firebase-admin';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Firebase Admin SDK configuration
// Option 1: Use service account file
const serviceAccountPath = join(__dirname, '..', 'firebase-service-account.json');

// Option 2: Use environment variables (recommended for production)
const serviceAccountEnv = {
  type: process.env.FIREBASE_TYPE || 'service_account',
  project_id: process.env.FIREBASE_PROJECT_ID,
  private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
  private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  client_email: process.env.FIREBASE_CLIENT_EMAIL,
  client_id: process.env.FIREBASE_CLIENT_ID,
  auth_uri: process.env.FIREBASE_AUTH_URI || 'https://accounts.google.com/o/oauth2/auth',
  token_uri: process.env.FIREBASE_TOKEN_URI || 'https://oauth2.googleapis.com/token',
  auth_provider_x509_cert_url: process.env.FIREBASE_AUTH_PROVIDER_X509_CERT_URL || 'https://www.googleapis.com/oauth2/v1/certs',
  client_x509_cert_url: process.env.FIREBASE_CLIENT_X509_CERT_URL
};

let serviceAccount;
let firebaseInitialized = false;

try {
  // Try to use service account file first (for development)
  console.log('[Firebase Admin] Trying to load service account from:', serviceAccountPath);
  serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'));
  console.log('[Firebase Admin] Service account file loaded successfully');
  console.log('[Firebase Admin] Project ID from file:', serviceAccount.project_id);
} catch (error) {
  console.log('[Firebase Admin] Service account file not found or invalid:', error.message);
  console.log('[Firebase Admin] Falling back to environment variables...');
  
  // Fallback to environment variables (for production)
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY) {
    serviceAccount = serviceAccountEnv;
    console.log('[Firebase Admin] Using environment variables for Firebase Admin');
    console.log('[Firebase Admin] Project ID from env:', process.env.FIREBASE_PROJECT_ID);
  } else {
    console.error('[Firebase Admin] CRITICAL: Firebase Admin SDK not configured!');
    console.error('[Firebase Admin] Please either:');
    console.error('  1. Place firebase-service-account.json in Chat-Backend folder, OR');
    console.error('  2. Set FIREBASE_PROJECT_ID and FIREBASE_PRIVATE_KEY environment variables');
  }
}

// Initialize Firebase Admin SDK
if (serviceAccount && !admin.apps.length) {
  try {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: serviceAccount.project_id || serviceAccount.projectId
    });
    firebaseInitialized = true;
    console.log('[Firebase Admin] Firebase Admin SDK initialized successfully');
  } catch (initError) {
    console.error('[Firebase Admin] Failed to initialize Firebase Admin:', initError.message);
    firebaseInitialized = false;
  }
} else if (admin.apps.length > 0) {
  console.log('[Firebase Admin] Firebase Admin SDK already initialized');
  firebaseInitialized = true;
} else {
  console.error('[Firebase Admin] Cannot initialize - no service account configured');
}

// Export Firebase messaging
export const messaging = admin.messaging();

// Helper functions
export const sendPushNotification = async (token, notification, data = {}) => {
  try {
    console.log('[FCM] Sending push notification to token:', token.substring(0, 20) + '...');
    console.log('[FCM] Notification title:', notification.title);
    console.log('[FCM] Notification body:', notification.body);
    
    if (!firebaseInitialized) {
      console.error('[FCM] Cannot send notification - Firebase Admin not initialized');
      return { success: false, error: 'Firebase Admin SDK not initialized' };
    }
    
    // const message = {
    //   token,
    //   notification: {
    //     title: notification.title,
    //     body: notification.body,
    //     icon: notification.icon || '/favicon.ico',
    //     badge: notification.badge || '/favicon.ico',
    //     sound: notification.sound || 'default',
    //     click_action: notification.clickAction
    //   },
    //   data,
    //   android: {
    //     priority: 'high',
    //     notification: {
    //       priority: 'high',
    //       defaultSound: true,
    //       defaultVibrateTimings: true,
    //       lightSettings: {
    //         color: '#FF0000FF',
    //         lightOnDurationMs: 1000,
    //         lightOffDurationMs: 1000
    //       }
    //     }
    //   },
    //   apns: {
    //     payload: {
    //       aps: {
    //         sound: 'default',
    //         badge: 1,
    //         contentAvailable: true
    //       }
    //     }
    //   },
    //   webpush: {
    //     headers: {
    //       Urgency: 'high'
    //     },
    //     notification: {
    //       title: notification.title,
    //       body: notification.body,
    //       icon: notification.icon || '/favicon.ico',
    //       badge: notification.badge || '/favicon.ico',
    //       vibrate: [200, 100, 200],
    //       requireInteraction: true,
    //       actions: [
    //         {
    //           action: 'open-chat',
    //           title: 'Open Chat'
    //         }
    //       ]
    //     }
    //   }
    // };

    const message = {
  token,
  notification: {
    title: notification.title,
    body: notification.body
  },
  data,
  android: {
    priority: 'high',
    notification: {
      priority: 'high',
      defaultSound: true,
      defaultVibrateTimings: true,
      lightSettings: {
        color: '#FF0000FF',
        lightOnDurationMs: 1000,
        lightOffDurationMs: 1000
      }
    }
  },
  apns: {
    payload: {
      aps: {
        sound: 'default',
        badge: 1,
        contentAvailable: true
      }
    }
  },
  webpush: {
    headers: {
      Urgency: 'high'
    },
    notification: {
      title: notification.title,
      body: notification.body,
      icon: notification.icon || '/favicon.ico',
      badge: '/favicon.ico',
      vibrate: [200, 100, 200],
      requireInteraction: true,
      actions: [
        { action: 'open-chat', title: 'Open Chat' },
        { action: 'dismiss', title: 'Dismiss' }
      ]
    },
    fcmOptions: {
      link: '/'
    }
  }
};
    const response = await messaging.send(message);
    console.log('[FCM] Push notification sent successfully, message ID:', response);
    return { success: true, messageId: response };
  } catch (error) {
    console.error('[FCM] Error sending push notification:', error);
    console.error('[FCM] Error code:', error.code);
    console.error('[FCM] Error message:', error.message);
    
    // Handle specific error codes
    if (error.code === 'messaging/registration-token-not-registered') {
      console.log('[FCM] Token is not registered - will be cleaned up');
      return { success: false, error: 'Token not registered', invalidToken: true };
    } else if (error.code === 'messaging/invalid-registration-token') {
      console.log('[FCM] Invalid token - will be cleaned up');
      return { success: false, error: 'Invalid token', invalidToken: true };
    } else if (error.code === 'messaging/unavailable') {
      return { success: false, error: 'FCM service unavailable', retryable: true };
    } else if (error.code === 'messaging/authentication-error') {
      console.error('[FCM] Firebase Admin authentication failed - check service account configuration');
      return { success: false, error: 'Firebase authentication failed' };
    }
    
    return { success: false, error: error.message };
  }
};

// Send multicast message to multiple tokens
export const sendMulticastNotification = async (tokens, notification, data = {}) => {
  try {
    console.log('[FCM Multicast] Sending to', tokens.length, 'tokens');
    
    if (!firebaseInitialized) {
      console.error('[FCM Multicast] Cannot send - Firebase Admin not initialized');
      return { success: false, error: 'Firebase Admin SDK not initialized' };
    }
    
    if (!tokens || tokens.length === 0) {
      console.warn('[FCM Multicast] No tokens provided');
      return { success: false, error: 'No tokens provided' };
    }
    
    console.log('[FCM Multicast] Tokens to send:', tokens.map(t => `${t.substring(0, 20)}...(${t.length})`));
    
    const message = {
      tokens,
      notification: {
        title: notification.title,
        body: notification.body
      },
      data: data,
      android: {
        priority: 'high',
        notification: {
          priority: 'high',
          defaultSound: true,
          defaultVibrateTimings: true,
        }
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
          }
        }
      },
      webpush: {
        headers: {
          Urgency: 'high'
        },
        notification: {
          title: notification.title,
          body: notification.body,
          icon: notification.icon || '/favicon.ico',
          badge: '/favicon.ico',
          tag: data.chatId || 'chat_message',
          renotify: true,
          vibrate: [200, 100, 200],
          requireInteraction: true,
          actions: [
            { action: 'open-chat', title: 'Open Chat' },
            { action: 'dismiss', title: 'Dismiss' }
          ]
        },
        fcmOptions: {
          link: '/'
        }
      }
    };

    console.log('[FCM Multicast] Calling messaging.sendMulticast...');
    const response = await messaging.sendEachForMulticast(message);
    console.log('[FCM Multicast] Response:', {
      successCount: response.successCount,
      failureCount: response.failureCount,
      total: tokens.length
    });
    
    // Log any failures
    if (response.failureCount > 0) {
      response.responses.forEach((resp, index) => {
        if (!resp.success) {
          console.warn(`[FCM Multicast] Token ${index} failed:`, resp.error?.code, resp.error?.message);
        }
      });
    }
    
    return {
      success: true,
      successCount: response.successCount,
      failureCount: response.failureCount,
      results: response.responses.map(r => ({ success: r.success, error: r.error?.message }))
    };
  } catch (error) {
    console.error('[FCM Multicast] Error sending multicast notification:', error);
    console.error('[FCM Multicast] Error code:', error.code);
    return { success: false, error: error.message };
  }
};

// Send topic notification
export const sendTopicNotification = async (topic, notification, data = {}) => {
  try {
    const message = {
      topic,
      notification: {
        title: notification.title,
        body: notification.body
      },
      data,
      android: {
        priority: 'high',
        notification: {
          priority: 'high',
          defaultSound: true,
          defaultVibrateTimings: true,
        }
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
          }
        }
      },
      webpush: {
        headers: {
          Urgency: 'high'
        },
        notification: {
          title: notification.title,
          body: notification.body,
          icon: notification.icon || '/favicon.ico',
          badge: '/favicon.ico',
          tag: data.chatId || 'topic_notification',
          renotify: true,
          vibrate: [200, 100, 200],
          requireInteraction: true,
          actions: [
            { action: 'open-chat', title: 'Open Chat' },
            { action: 'dismiss', title: 'Dismiss' }
          ]
        },
        fcmOptions: {
          link: '/'
        }
      }
    };

    const response = await messaging.send(message);
    console.log('Topic notification sent:', response);
    return { success: true, messageId: response };
  } catch (error) {
    console.error('Error sending topic notification:', error);
    return { success: false, error: error.message };
  }
};

// Export Firebase initialization status for other modules to check
export { firebaseInitialized };

export default admin;
