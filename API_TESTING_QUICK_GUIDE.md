# API Testing Quick Guide

## Base URL
```
http://localhost:5000
```

## Authentication Routes

### 1. Register User
**POST** `/api/auth/register`

**Body (form-data):**
```
name: Alice
email: alice@example.com
password: password123
avatar: (optional image file)
```

**Response (201):**
```json
{
  "success": true,
  "message": "OTP sent to your email",
  "user": {
    "_id": "664abc...",
    "name": "Alice",
    "email": "alice@example.com",
    "avatar": "https://api.dicebear.com/...",
    "isVerified": false
  }
}
```

### 2. Verify OTP
**POST** `/api/auth/verify-otp`

**Body (JSON):**
```json
{
  "email": "alice@example.com",
  "otp": "123456"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Email verified successfully",
  "token": "eyJhbGciOiJIUzI1NiIsIn...",
  "user": {
    "_id": "664abc...",
    "name": "Alice",
    "email": "alice@example.com",
    "isVerified": true
  }
}
```

### 3. Login
**POST** `/api/auth/login`

**Body (JSON):**
```json
{
  "email": "alice@example.com",
  "password": "password123"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Login successful",
  "token": "eyJhbGciOiJIUzI1NiIsIn...",
  "user": {
    "_id": "664abc...",
    "name": "Alice",
    "email": "alice@example.com",
    "isOnline": true
  }
}
```

### 4. Get Profile
**GET** `/api/auth/profile`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Response (200):**
```json
{
  "success": true,
  "user": {
    "_id": "664abc...",
    "name": "Alice",
    "email": "alice@example.com",
    "avatar": "https://api.dicebear.com/...",
    "status": "Hey there! I am using Chat App",
    "isOnline": true,
    "isVerified": true
  }
}
```

### 5. Update Profile
**PUT** `/api/auth/profile`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Body (form-data):**
```
name: Alice Smith
status: "Working from home today"
avatar: (optional image file)
```

**Response (200):**
```json
{
  "success": true,
  "message": "Profile updated successfully",
  "user": {
    "_id": "664abc...",
    "name": "Alice Smith",
    "email": "alice@example.com",
    "avatar": "https://api.dicebear.com/...",
    "status": "Working from home today"
  }
}
```

### 6. Logout
**POST** `/api/auth/logout`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Response (200):**
```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

### 7. Forgot Password
**POST** `/api/auth/forgot-password`

**Body (JSON):**
```json
{
  "email": "alice@example.com"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Reset link sent to email"
}
```

### 8. Resend OTP
**POST** `/api/auth/resend-otp`

**Body (JSON):**
```json
{
  "email": "alice@example.com"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "New OTP sent"
}
```

## Chat Routes

### 9. Create One-to-One Chat
**POST** `/api/chat/one-to-one`

**Headers:**
```
Authorization: Bearer <your_token>
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "participantId": "664def..."
}
```

**Response (201):**
```json
{
  "success": true,
  "message": "One-to-one chat created successfully",
  "chat": {
    "_id": "664chat...",
    "isGroup": false,
    "participants": [
      {
        "user": {
          "_id": "664abc...",
          "name": "Alice",
          "avatar": "https://api.dicebear.com/..."
        },
        "role": "admin"
      },
      {
        "user": {
          "_id": "664def...",
          "name": "Bob",
          "avatar": "https://api.dicebear.com/..."
        },
        "role": "member"
      }
    ]
  }
}
```

### 10. Create Group Chat
**POST** `/api/chat/group`

**Headers:**
```
Authorization: Bearer <your_token>
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "groupName": "Dev Team",
  "groupDescription": "Our development group",
  "participantIds": ["664def...", "664ghi..."]
}
```

**Response (201):**
```json
{
  "success": true,
  "message": "Group chat created successfully",
  "chat": {
    "_id": "664group...",
    "isGroup": true,
    "groupName": "Dev Team",
    "groupDescription": "Our development group",
    "participants": [...]
  }
}
```

### 11. Get All Chats
**GET** `/api/chat`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Query Parameters (optional):**
```
?page=1&limit=20&type=one-to-one
```

**Response (200):**
```json
{
  "success": true,
  "count": 5,
  "total": 10,
  "page": 1,
  "pages": 2,
  "chats": [...]
}
```

### 12. Get Single Chat
**GET** `/api/chat/:chatId`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Response (200):**
```json
{
  "success": true,
  "chat": {
    "_id": "664chat...",
    "isGroup": false,
    "participants": [...],
    "lastMessage": {...}
  }
}
```

## Message Routes

### 13. Send Message
**POST** `/api/message`

**Headers:**
```
Authorization: Bearer <your_token>
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "chatId": "664chat...",
  "content": "Hello there!",
  "messageType": "text"
}
```

**Response (201):**
```json
{
  "success": true,
  "message": "Message sent successfully",
  "data": {
    "_id": "664msg...",
    "sender": {
      "_id": "664abc...",
      "name": "Alice",
      "avatar": "https://api.dicebear.com/..."
    },
    "chat": "664chat...",
    "content": "Hello there!",
    "messageType": "text",
    "deliveryStatus": "sent",
    "createdAt": "2026-04-15T10:00:00.000Z"
  }
}
```

### 14. Get Messages
**GET** `/api/message/:chatId`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Query Parameters:**
```
?page=1&limit=20
```

**Response (200):**
```json
{
  "success": true,
  "count": 20,
  "total": 100,
  "page": 1,
  "pages": 5,
  "messages": [
    {
      "_id": "664msg...",
      "sender": {
        "_id": "664abc...",
        "name": "Alice",
        "avatar": "https://api.dicebear.com/..."
      },
      "content": "Hello there!",
      "messageType": "text",
      "createdAt": "2026-04-15T10:00:00.000Z"
    }
  ]
}
```

### 15. Edit Message
**PUT** `/api/message/:messageId`

**Headers:**
```
Authorization: Bearer <your_token>
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "content": "Updated message text"
}
```

**Response (200):**
```json
{
  "success": true,
  "message": "Message edited successfully",
  "data": {
    "_id": "664msg...",
    "content": "Updated message text",
    "editedAt": "2026-04-15T10:05:00.000Z"
  }
}
```

### 16. Delete Message
**DELETE** `/api/message/:messageId`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Response (200):**
```json
{
  "success": true,
  "message": "Message deleted successfully"
}
```

### 17. Mark Messages as Read
**POST** `/api/message/:chatId/read`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Response (200):**
```json
{
  "success": true,
  "message": "5 messages marked as read",
  "readCount": 5
}
```

### 18. Get Unread Counts
**GET** `/api/message/unread-count`

**Headers:**
```
Authorization: Bearer <your_token>
```

**Response (200):**
```json
{
  "success": true,
  "totalUnread": 7,
  "unreadCounts": {
    "664chat1...": 3,
    "664chat2...": 4
  }
}
```

## Error Responses

### 400 Bad Request
```json
{
  "success": false,
  "message": "Please provide email and password"
}
```

### 401 Unauthorized
```json
{
  "success": false,
  "message": "Invalid token."
}
```

### 403 Forbidden
```json
{
  "success": false,
  "message": "Access denied. You are not a participant of this chat"
}
```

### 404 Not Found
```json
{
  "success": false,
  "message": "User not found"
}
```

### 409 Conflict
```json
{
  "success": false,
  "message": "Email already registered"
}
```

### 500 Server Error
```json
{
  "success": false,
  "message": "Server Error"
}
```

## Testing Flow

1. **Register** a new user
2. **Verify OTP** (check email for OTP)
3. **Login** to get token
4. Use the **token** in Authorization header for all protected routes
5. **Create chats** and **send messages**
6. **Test pagination** with page/limit parameters
7. **Test real-time** with Socket.IO connection

## Rate Limits

- **OTP routes**: 5 attempts per 15 minutes
- **Login route**: 10 attempts per 15 minutes
