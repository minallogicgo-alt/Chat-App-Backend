import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  chat: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Chat',
    required: true
  },
  content: {
    type: String,
    required: function() {
      return !this.media;
    },
    trim: true,
    maxlength: [2000, 'Message cannot exceed 2000 characters']
  },
  media: {
    url: String,
    originalname: String,
    filename: String,
    mimetype: String,
    size: Number,
    resource_type: String
  },
  messageType: {
    type: String,
    enum: ['text', 'image', 'video', 'audio', 'pdf', 'file'],
    default: 'text'
  },
  replyTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Message",
  },
  isEdited: {
    type: Boolean,
    default: false,
  },
  editedAt: Date,
  // Message status tracking
  status: {
    type: String,
    enum: ["sent", "delivered", "seen"],
    default: "sent",
  },
  deliveredTo: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    deliveredAt: {
      type: Date,
      default: Date.now
    }
  }],
  seenBy: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    seenAt: {
      type: Date,
      default: Date.now
    }
  }],
  reactions: [{
    emoji: {
      type: String,
      required: true
    },
    users: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],
    count: {
      type: Number,
      default: 0
    }
  }],
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

messageSchema.index({ chat: 1, createdAt: -1 });
messageSchema.index({ sender: 1 });

export default mongoose.model('Message', messageSchema);
