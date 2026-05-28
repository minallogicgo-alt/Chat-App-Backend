import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import TokenBlacklist from '../models/TokenBlacklist.js';
import { config } from '../config/config.js';

class UserService {
  async registerUser(userData) {
    const { username, email, password } = userData;

    const existingUser = await User.findOne({
      $or: [{ email }, { username }]
    });

    if (existingUser) {
      if (existingUser.email === email) {
        throw new Error('Email is already registered');
      }
      if (existingUser.username === username) {
        throw new Error('Username is already taken');
      }
    }

    const user = new User({
      username,
      email,
      password
    });

    await user.save();

    const token = this.generateToken(user._id);

    return {
      user: user.toJSON(),
      token
    };
  }

  async loginUser(email, password) {
    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      throw new Error('Invalid credentials');
    }

    const isPasswordValid = await user.comparePassword(password);

    if (!isPasswordValid) {
      throw new Error('Invalid credentials');
    }

    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    const token = this.generateToken(user._id);

    return {
      user: user.toJSON(),
      token
    };
  }

  async getUserById(userId) {
    const user = await User.findById(userId);
    
    if (!user) {
      throw new Error('User not found');
    }

    return user.toJSON();
  }

  async updateUserProfile(userId, updateData) {
    const { username, avatar } = updateData;

    if (username) {
      const existingUser = await User.findOne({ 
        username, 
        _id: { $ne: userId } 
      });

      if (existingUser) {
        throw new Error('Username is already taken');
      }
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { username, avatar },
      { new: true, runValidators: true }
    );

    if (!user) {
      throw new Error('User not found');
    }

    return user.toJSON();
  }

  async logoutUser(userId, token) {
    // Update user status
    await User.findByIdAndUpdate(userId, {
      isOnline: false,
      lastSeen: new Date(),
      socketId: null
    });

    // Add token to blacklist
    await TokenBlacklist.create({
      token,
      userId,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
    });
  }

  generateToken(userId) {
    return jwt.sign(
      { id: userId },
      config.jwtSecret,
      { expiresIn: config.jwtExpire }
    );
  }

  async searchUsers(query, currentUserId) {
    const users = await User.find({
      $and: [
        { _id: { $ne: currentUserId } },
        {
          $or: [
            { username: { $regex: query, $options: 'i' } },
            { email: { $regex: query, $options: 'i' } }
          ]
        }
      ]
    }).select('username email avatar isOnline lastSeen');

    return users;
  }
}

export default new UserService();
