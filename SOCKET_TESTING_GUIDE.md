# Socket.IO Testing Guide - Postman & WebSocket

## Overview
This guide covers testing your production-ready real-time chat system with Postman's WebSocket testing capabilities.

## Prerequisites
- Postman Desktop App (v9.0+ with WebSocket support)
- Your backend server running on `http://localhost:5000`

## 1. Authentication Setup

### Step 1: Register User
**POST** `http://localhost:5000/api/auth/register`

**Body (form-data):**
```
name: TestUser
email: test@example.com
password: password123
```

**Response (201):**
```json
{
  "success": true,
  "message": "OTP sent to your email",
  "user": {
    "_id": "64f1a2b3c4d5e6f7g8h9i0j",
    "name": "TestUser",
    "email": "test@example.com",
    "avatar": "https://api.dicebear.com/7.x/initials/svg?seed=TestUser",
    "isVerified": false
  }
}
```

### Step 2: Verify OTP (Check email for OTP)
**POST** `http://localhost:5000/api/auth/verify-otp`

**Body (JSON):**
```json
{
  "email": "test@example.com",
  "otp": "123456"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Email verified successfully",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "_id": "64f1a2b3c4d5e6f7g8h9i0j",
    "name": "TestUser",
    "email": "test@example.com",
    "isVerified": true
  }
}
```

### Step 3: Login
**POST** `http://localhost:5000/api/auth/login`

**Body (JSON):**
```json
{
  "email": "test@example.com",
  "password": "password123"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "_id": "64f1a2b3c4d5e6f7g8h9i0j",
    "name": "TestUser",
    "email": "test@example.com",
    "isOnline": true
  }
}
```

## 2. WebSocket Connection Testing

### Step 4: Connect to Socket.IO
In Postman:
1. Click **New** → **WebSocket**
2. Enter URL: `http://localhost:5000`
3. Click **Connect**

**Note**: Socket.IO automatically upgrades HTTP to WebSocket. Use regular HTTP URL.

### Step 5: Authenticate Socket
After connection, send authentication message:

**Message Type:** `Message`
**Data:**
```json
{
  "0": {
    "type": 0,
    "nsp": "/",
    "data": [
      {
        "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
      }
    ],
    "id": 0
  }
}
```

**Expected Response:**
```json
{
  "0": {
    "type": 0,
    "nsp": "/",
    "data": [
      {
        "sid": "socket_id_here",
        "pingInterval": 25000,
        "pingTimeout": 60000
      }
    ],
    "id": 0
  }
}
```

## 3. Real-Time Events Testing

### Step 6: Create One-to-One Chat
**POST** `http://localhost:5000/api/chat/one-to-one`

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "participantId": "64f1a2b3c4d5e6f7g8h9i0k"
}
```

### Step 7: Join Chat Room
**Message Type:** `Message`
**Data:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "join-chat",
      "64f1a2b3c4d5e6f7g8h9i0l"
    ],
    "id": 1
  }
}
```

**Expected Response:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      {
        "success": true,
        "message": "Joined chat successfully"
      }
    ],
    "id": 1
  }
}
```

### Step 8: Send Message
**POST** `http://localhost:5000/api/message`

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "chatId": "64f1a2b3c4d5e6f7g8h9i0l",
  "content": "Hello from Postman!",
  "messageType": "text"
}
```

**Expected WebSocket Response:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "new-message",
      {
        "chatId": "64f1a2b3c4d5e6f7g8h9i0l",
        "message": {
          "_id": "64f1a2b3c4d5e6f7g8h9i0m",
          "sender": {
            "_id": "64f1a2b3c4d5e6f7g8h9i0j",
            "name": "TestUser",
            "avatar": "https://api.dicebear.com/7.x/initials/svg?seed=TestUser"
          },
          "content": "Hello from Postman!",
          "messageType": "text",
          "createdAt": "2026-04-20T12:46:00.000Z"
        }
      }
    ],
    "id": 2
  }
}
```

### Step 9: Typing Indicator
**Message Type:** `Message`
**Data:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "typing",
      {
        "chatId": "64f1a2b3c4d5e6f7g8h9i0l",
        "isTyping": true
      }
    ],
    "id": 3
  }
}
```

**Expected Response (to other users in chat):**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "typing",
      {
        "userId": "64f1a2b3c4d5e6f7g8h9i0j",
        "isTyping": true,
        "timestamp": "2026-04-20T12:46:30.000Z"
      }
    ],
    "id": 4
  }
}
```

### Step 10: Get Active Devices
**Message Type:** `Message`
**Data:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "get-active-devices"
    ],
    "id": 5
  }
}
```

**Expected Response:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      {
        "success": true,
        "devices": [
          {
            "socketId": "socket_id_1",
            "userAgent": "Mozilla/5.0...",
            "ipAddress": "::1",
            "connectedAt": "2026-04-20T12:46:00.000Z"
          }
        ]
      }
    ],
    "id": 6
  }
}
```

### Step 11: Heartbeat Testing
**Message Type:** `Message`
**Data:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "heartbeat"
    ],
    "id": 7
  }
}
```

**Expected Response:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "heartbeat-ack"
    ],
    "id": 8
  }
}
```

### Step 12: Leave Chat Room
**Message Type:** `Message`
**Data:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "leave-chat",
      "64f1a2b3c4d5e6f7g8h9i0l"
    ],
    "id": 9
  }
}
```

### Step 13: Disconnect Test
Close the WebSocket connection manually in Postman and check server logs for:
```
User disconnected: socket_id | UserId: 64f1a2b3c4d5e6f7g8h9i0j | Reason: client namespace disconnect
```

## 4. Multi-Device Testing

### Step 14: Test Multiple Connections
1. Open **2 WebSocket connections** in Postman
2. Authenticate both with the same token
3. Both should connect successfully
4. Send `get-active-devices` from both connections
5. Each should show 2 active devices

### Step 15: Test Disconnect Behavior
1. Close one WebSocket connection
2. User should remain online (second connection active)
3. Close the second connection
4. User should now be marked offline

## 5. Error Testing

### Step 16: Invalid Room Access
Try to join a chat you're not a participant in:
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "join-chat",
      "invalid_chat_id"
    ],
    "id": 10
  }
}
```

**Expected Error Response:**
```json
{
  "0": {
    "type": 2,
    "nsp": "/",
    "data": [
      "error",
      {
        "message": "Access denied: Not a chat participant"
      }
    ],
    "id": 11
  }
}
```

### Step 17: Invalid Token
Connect with invalid JWT token:
```json
{
  "0": {
    "type": 0,
    "nsp": "/",
    "data": [
      {
        "token": "invalid_token_here"
      }
    ],
    "id": 12
  }
}
```

**Expected Error Response:**
```json
{
  "0": {
    "type": 4,
    "nsp": "/",
    "data": [
      {
        "message": "Authentication error: Invalid token"
      }
    ],
    "id": 13
  }
}
```

## 6. Health Check

### Step 18: Server Health
**GET** `http://localhost:5000/health`

**Expected Response:**
```json
{
  "success": true,
  "message": "Server is running",
  "timestamp": "2026-04-20T12:46:00.000Z",
  "environment": "development"
}
```

## 7. Advanced Testing Scenarios

### Test Multi-Device Message Delivery
1. Connect 2 devices with same user
2. Join both to same chat
3. Send message via HTTP API
4. Both WebSocket connections should receive the message

### Test Connection Health
1. Connect and don't send heartbeat for 60+ seconds
2. Server should automatically clean up the connection
3. Check server logs for cleanup messages

### Test Security
1. Try to join unauthorized chat rooms
2. Try to send typing events to invalid chats
3. All should be rejected with proper error messages

## Expected Server Logs

Your improved socket system should show logs like:
```
User connected: socket_id_1 | UserId: 64f1a2b3c4d5e6f7g8h9i0j | Device: Mozilla/5.0...
User 64f1a2b3c4d5e6f7g8h9i0j joined chat 64f1a2b3c4d5e6f7g8h9i0l
User 64f1a2b3c4d5e6f7g8h9i0j still has 1 active connections
User disconnected: socket_id_1 | UserId: 64f1a2b3c4d5e6f7g8h9i0j | Reason: client namespace disconnect
User 64f1a2b3c4d5e6f7g8h9i0j marked as offline - no active connections
```

## Success Indicators

✅ **Multi-Device Support**: Multiple connections per user work
✅ **Security**: Unauthorized room access is blocked
✅ **Health Monitoring**: Stale connections are cleaned up
✅ **Error Handling**: Proper error responses for invalid requests
✅ **Real-time Events**: Messages, typing, status updates work instantly

Your production-ready socket system is now fully testable!
