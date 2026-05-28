import mongoose from 'mongoose';

const chatSchema = new mongoose.Schema({
  participants: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    joinedAt: {
      type: Date,
      default: Date.now
    },
    role: {
      type: String,
      enum: ['admin', 'member'],
      default: 'member'
    }
  }],
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  isGroup: {
    type: Boolean,
    default: false
  },
  groupName: {
    type: String,
    required: function() {
      return this.isGroup;
    },
    trim: true,
    maxlength: [50, 'Group name cannot exceed 50 characters']
  },
  groupDescription: {
    type: String,
    maxlength: [200, 'Group description cannot exceed 200 characters']
  },
  groupAvatar: {
    type: String,
    default: ''
  },
  lastMessage: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Message'
  },
  unreadCounts: {
    type: Map,
    of: Number,
    default: new Map()
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

chatSchema.index({ participants: 1 });
chatSchema.index({ updatedAt: -1 });
chatSchema.index({ "participants.user": 1, isActive: 1 });
chatSchema.index({ "participants.user": 1, updatedAt: -1 });

chatSchema.methods.getUnreadCount = function(userId) {
  return this.unreadCounts.get(userId.toString()) || 0;
};

chatSchema.methods.incrementUnreadCount = function(userId) {
  const currentCount = this.getUnreadCount(userId);
  this.unreadCounts.set(userId.toString(), currentCount + 1);
};

chatSchema.methods.resetUnreadCount = function(userId) {
  this.unreadCounts.set(userId.toString(), 0);
};

export default mongoose.model('Chat', chatSchema);
