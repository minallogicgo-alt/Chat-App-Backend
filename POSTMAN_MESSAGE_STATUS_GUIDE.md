# Message Status Testing Guide - Postman

## Overview
This guide helps you test the **sent → delivered → seen** message status flow for both one-to-one and group chats.

## Message Status Flow

```
Message Created → Sent → Delivered → Seen
     ↓              ↓        ↓         ↓
  status:       status:   status:   status:
  "sent"       "sent"   "delivered"  "seen"
```

### Status Definitions
- **sent**: Message created in database (default)
- **delivered**: Message received by recipient(s) device/app
- **seen**: Message viewed/opened by recipient(s)

---

## Prerequisites

1. **Two or more users created** (with valid JWT tokens)
2. **Chat created** (one-to-one or group)
3. **Message sent** in that chat

---

## ONE-TO-ONE CHAT Testing

### Step 1: Send a Message (User A)

**Endpoint:** `POST {{baseUrl}}/api/message`

**Headers:**
```
Authorization: Bearer {{userA_token}}
Content-Type: application/json
```

**Body:**
```json
{
  "chatId": "{{chatId}}",
  "content": "Hello, this is a test message!"
}
```

**Expected Response:**
```json
{
  "success": true,
  "message": "Message sent successfully",
  "data": {
    "_id": "messageIdHere",
    "status": "sent",
    "content": "Hello, this is a test message!",
    "sender": { "_id": "userA_id", "name": "User A" },
    "deliveredTo": [],
    "seenBy": [],
    "createdAt": "2024-01-15T10:30:00.000Z"
  }
}
```

**Note the `messageId` from the response - you'll need it for the next steps.**

---

### Step 2: Get Message Status (Verify "sent")

**Endpoint:** `GET {{baseUrl}}/api/message/{{chatId}}`

**Headers:**
```
Authorization: Bearer {{userA_token}}
```

**Check the response:**
- `status` should be `"sent"`
- `deliveredTo` array should be empty `[]`
- `seenBy` array should be empty `[]`

---

### Step 3: Mark Message as "Delivered" (User B)

**Endpoint:** `POST {{baseUrl}}/api/message-status/{{messageId}}/delivered`

**Headers:**
```
Authorization: Bearer {{userB_token}}
Content-Type: application/json
```

**Body:** Empty (no body needed)

**Expected Response:**
```json
{
  "success": true,
  "message": "Message marked as delivered",
  "data": {
    "messageId": "messageIdHere",
    "status": "delivered"
  }
}
```

**Important:** User B calls this endpoint, NOT User A (sender cannot mark their own message as delivered)

---

### Step 4: Verify "delivered" Status (User A)

**Endpoint:** `GET {{baseUrl}}/api/message/{{chatId}}`

**Headers:**
```
Authorization: Bearer {{userA_token}}
```

**Check the response:**
```json
{
  "messages": [
    {
      "_id": "messageIdHere",
      "status": "delivered",
      "deliveredTo": [
        {
          "user": "userB_id",
          "deliveredAt": "2024-01-15T10:31:00.000Z"
        }
      ],
      "seenBy": []
    }
  ]
}
```

- `status` is now `"delivered"`
- `deliveredTo` contains User B's ID
- `seenBy` is still empty `[]`

---

### Step 5: Mark Message as "Seen" (User B)

**Endpoint:** `POST {{baseUrl}}/api/message-status/{{messageId}}/seen`

**Headers:**
```
Authorization: Bearer {{userB_token}}
Content-Type: application/json
```

**Expected Response:**
```json
{
  "success": true,
  "message": "Message marked as seen",
  "data": {
    "messageId": "messageIdHere",
    "status": "seen"
  }
}
```

---

### Step 6: Verify "seen" Status (User A)

**Endpoint:** `GET {{baseUrl}}/api/message/{{chatId}}`

**Check the response:**
```json
{
  "messages": [
    {
      "_id": "messageIdHere",
      "status": "seen",
      "deliveredTo": [
        {
          "user": "userB_id",
          "deliveredAt": "2024-01-15T10:31:00.000Z"
        }
      ],
      "seenBy": [
        {
          "user": "userB_id",
          "seenAt": "2024-01-15T10:32:00.000Z"
        }
      ]
    }
  ]
}
```

- `status` is now `"seen"`
- `deliveredTo` has User B with timestamp
- `seenBy` has User B with timestamp

---

## GROUP CHAT Testing

Group chats work the same way, but status updates when **ALL** non-sender participants have received/seen the message.

### Scenario: 3 Users (User A, B, C) in a Group Chat

#### Step 1: Send Message (User A)

Same as one-to-one. Message status starts as `"sent"`.

---

#### Step 2: User B Marks as Delivered

**Endpoint:** `POST {{baseUrl}}/api/message-status/{{messageId}}/delivered`
**Headers:** `Authorization: Bearer {{userB_token}}`

**Response:**
```json
{
  "success": true,
  "message": "Message marked as delivered",
  "data": {
    "messageId": "...",
    "status": "sent"  // Still "sent" because User C hasn't received it yet
  }
}
```

---

#### Step 3: User C Marks as Delivered

**Endpoint:** `POST {{baseUrl}}/api/message-status/{{messageId}}/delivered`
**Headers:** `Authorization: Bearer {{userC_token}}`

**Response:**
```json
{
  "success": true,
  "message": "Message marked as delivered",
  "data": {
    "messageId": "...",
    "status": "delivered"  // Now "delivered" because ALL participants received it
  }
}
```

**Status changes to "delivered" only when both B and C have marked it as delivered.**

---

#### Step 4: Mark All Messages as Seen (Bulk Action)

Instead of marking each message individually, you can mark all messages in a chat as seen:

**Endpoint:** `POST {{baseUrl}}/api/message-status/chat/{{chatId}}/seen-all`

**Headers:**
```
Authorization: Bearer {{userB_token}}
Content-Type: application/json
```

**Expected Response:**
```json
{
  "success": true,
  "message": "Marked 5 messages as seen",
  "data": {
    "chatId": "...",
    "messagesMarked": 5
  }
}
```

---

## Quick Reference: All Status Endpoints

| Action | Endpoint | Who Calls It | When |
|--------|----------|--------------|------|
| **Send Message** | `POST /api/message` | Sender | Creating message |
| **Mark Delivered** | `POST /api/message-status/:messageId/delivered` | Recipient | Message received |
| **Mark Seen** | `POST /api/message-status/:messageId/seen` | Recipient | Message viewed |
| **Mark All Seen** | `POST /api/message-status/chat/:chatId/seen-all` | Recipient | Bulk mark as seen |
| **Get Messages** | `GET /api/message/:chatId` | Anyone in chat | Check current status |

---

## Postman Collection Structure

### Recommended Folder Structure

```
📁 Chat App API
├── 📁 Authentication
│   ├── POST Login User A
│   ├── POST Login User B
│   └── POST Login User C
├── 📁 One-to-One Chat
│   ├── POST Create Chat
│   ├── POST Send Message
│   ├── GET Get Messages (Check Status)
│   ├── POST Mark as Delivered
│   └── POST Mark as Seen
└── 📁 Group Chat
    ├── POST Create Group Chat
    ├── POST Send Message
    ├── POST Mark Delivered (User B)
    ├── POST Mark Delivered (User C)
    └── POST Mark All as Seen
```

---

## Testing Checklist

### One-to-One Chat
- [ ] User A sends message → Status: "sent"
- [ ] User B marks delivered → Status: "delivered"
- [ ] User B marks seen → Status: "seen"
- [ ] Verify `deliveredTo` and `seenBy` arrays are populated correctly
- [ ] Verify timestamps are accurate

### Group Chat (3+ users)
- [ ] User A sends message → Status: "sent"
- [ ] User B marks delivered → Status stays "sent"
- [ ] User C marks delivered → Status changes to "delivered"
- [ ] User B marks seen → Status stays "delivered"
- [ ] User C marks seen → Status changes to "seen"
- [ ] Verify all users appear in `deliveredTo` and `seenBy` arrays

---

## Common Errors & Solutions

### Error: "Cannot mark your own message as delivered/seen"
**Solution:** Only the recipient (not sender) should call the delivered/seen endpoints.

### Error: "Message not found"
**Solution:** Check that the `messageId` is correct and the message exists.

### Error: "Access denied. You are not a participant"
**Solution:** The user calling the endpoint must be a participant in the chat.

### Error: Status doesn't update to "delivered" or "seen"
**Solution:** In group chats, ALL non-sender participants must mark the message before status updates. Check that every recipient has called the endpoint.

---

## Socket.IO Real-Time Events

When testing with a connected client, these events are emitted:

| Event | When | Payload |
|-------|------|---------|
| `message-status` | Status changes | `{ messageId, status, userId, chatId }` |
| `messages-seen` | Bulk mark as seen | `{ chatId, userId, messageIds }` |

---

## Example: Complete Test Flow in Postman

### Test Script (for "Mark as Delivered" endpoint)

Add this to the "Tests" tab in Postman:

```javascript
// Parse response
const jsonData = pm.response.json();

// Tests
pm.test("Status code is 200", function () {
    pm.response.to.have.status(200);
});

pm.test("Response has success true", function () {
    pm.expect(jsonData.success).to.eql(true);
});

pm.test("Status should be 'delivered' or 'sent'", function () {
    const validStatuses = ['sent', 'delivered', 'seen'];
    pm.expect(validStatuses).to.include(jsonData.data.status);
});

// Save message ID to environment (if needed)
if (jsonData.data && jsonData.data.messageId) {
    pm.environment.set("messageId", jsonData.data.messageId);
}
```

---

## Summary

✅ **Backend Implementation Status:**
- Message status tracking: **Implemented**
- One-to-one chat status: **Working**
- Group chat status: **Working**
- Real-time socket events: **Implemented**
- Bulk mark as seen: **Implemented**

**Ready for React frontend integration!**
