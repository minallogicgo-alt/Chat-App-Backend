import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    minlength: [2, 'Name must be at least 2 characters long'],
    maxlength: [50, 'Name cannot exceed 50 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    trim: true,
    lowercase: true,
    match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/, 'Please enter a valid email']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [8, 'Password must be at least 8 characters long'],
    select: false
  },
  avatar: {
    type: String,
    default: ''
  },
  status: {
    type: String,
    default: 'Hey there! I am using Chat App',
    maxlength: [200, 'Status cannot exceed 200 characters'],
    trim: true
  },
  isOnline: {
    type: Boolean,
    default: false
  },
  lastSeen: {
    type: Date,
    default: Date.now
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  otp: {
    type: String,
    select: false
  },
  otpExpiry: {
    type: Date,
    select: false
  },
  resetPasswordToken: {
    type: String,
    select: false
  },
  resetPasswordExpiry: {
    type: Date,
    select: false
  },
  socketId: {
    type: String,
    default: null
  },
  fcmTokens: [{
    token: {
      type: String,
      required: true
    },
    deviceInfo: {
      userAgent: String,
      platform: String,
      browser: String
    },
    lastUsed: {
      type: Date,
      default: Date.now
    },
    isActive: {
      type: Boolean,
      default: true
    }
  }]
}, {
  timestamps: true
});

userSchema.pre('save', async function() {
  if (!this.isModified('password')) return;
  
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toPublicJSON = function() {
  const userObject = this.toObject();
  delete userObject.password;
  delete userObject.otp;
  delete userObject.otpExpiry;
  delete userObject.resetPasswordToken;
  delete userObject.resetPasswordExpiry;
  delete userObject.socketId;
  return userObject;
};

userSchema.methods.toJSON = function() {
  return this.toPublicJSON();
};

userSchema.methods.generateDiceBearAvatar = function() {
  if (!this.avatar) {
    this.avatar = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(this.name)}`;
  }
};

// FCM Token Management Methods
userSchema.methods.addFCMToken = function(token, deviceInfo = {}) {
  // Remove existing token if it exists (to handle token refresh)
  this.fcmTokens = this.fcmTokens.filter(fcmToken => fcmToken.token !== token);
  
  // Add new token
  this.fcmTokens.push({
    token,
    deviceInfo,
    lastUsed: new Date(),
    isActive: true
  });
  
  // Keep only last 5 tokens per user (cleanup)
  this.fcmTokens = this.fcmTokens
    .sort((a, b) => b.lastUsed - a.lastUsed)
    .slice(0, 5);
};

userSchema.methods.removeFCMToken = function(token) {
  this.fcmTokens = this.fcmTokens.filter(fcmToken => fcmToken.token !== token);
};

userSchema.methods.getActiveFCMTokens = function() {
  return this.fcmTokens.filter(fcmToken => fcmToken.isActive);
};

userSchema.methods.updateTokenActivity = function(token) {
  const tokenObj = this.fcmTokens.find(fcmToken => fcmToken.token === token);
  if (tokenObj) {
    tokenObj.lastUsed = new Date();
    tokenObj.isActive = true;
  }
};

const User = mongoose.model('User', userSchema);

export default User;
