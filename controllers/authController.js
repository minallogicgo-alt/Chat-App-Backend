import jwt from "jsonwebtoken";
import User from "../models/User.js";
import {
  sendEmail,
  otpEmailTemplate,
  resetPasswordEmailTemplate,
} from "../utils/sendEmail.js";
import {
  generateOTP,
  hashOTP,
  compareOTP,
  generateResetToken,
  hashToken,
} from "../utils/generateOTP.js";
import { deleteFromCloudinary } from "../middleware/upload.js";
import { cloudinary } from "../config/cloudinary.js";
import NotificationService from "../services/notificationService.js";

// Password strength validation function
const validatePasswordStrength = (password) => {
  const minLength = 8;
  const hasUpperCase = /[A-Z]/.test(password);
  const hasLowerCase = /[a-z]/.test(password);
  const hasNumbers = /\d/.test(password);
  const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password);
  
  if (password.length < minLength) {
    return {
      isValid: false,
      message: `Password must be at least ${minLength} characters long`
    };
  }
  
  if (!hasUpperCase) {
    return {
      isValid: false,
      message: "Password must contain at least one uppercase letter"
    };
  }
  
  if (!hasLowerCase) {
    return {
      isValid: false,
      message: "Password must contain at least one lowercase letter"
    };
  }
  
  if (!hasNumbers) {
    return {
      isValid: false,
      message: "Password must contain at least one number"
    };
  }
  
  if (!hasSpecialChar) {
    return {
      isValid: false,
      message: "Password must contain at least one special character (!@#$%^&*(),.?\":{}|<>)"
    };
  }
  
  return { isValid: true };
};

const generateJWT = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || "7d",
  });
};

export const register = async (req, res) => {
  try {
    // Handle both regular and spaced field names from form-data
    let name = req.body.name || req.body["name "];
    const { email, password } = req.body;

    const finalName = name;


    if (
      !finalName ||
      !email ||
      !password ||
      finalName.trim() === "" ||
      email.trim() === "" ||
      password.trim() === ""
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide name, email, and password",
      });
    }

    if (finalName.length < 2 || finalName.length > 50) {
      return res.status(400).json({
        success: false,
        message: "Name must be between 2 and 50 characters",
      });
    }

    // Password strength validation
    const passwordValidation = validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: passwordValidation.message,
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Email already registered",
      });
    }

    let avatarUrl = "";

    if (req.file) {
      avatarUrl = req.file.path;
    } else {
      avatarUrl = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(finalName)}`;
    }

    const user = new User({
      name: finalName,
      email,
      password,
      avatar: avatarUrl,
      isVerified: false,
    });

    await user.save();

    const otp = generateOTP();
    const hashedOTP = await hashOTP(otp);
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

    user.otp = hashedOTP;
    user.otpExpiry = otpExpiry;
    await user.save();

    // Try to send email, but don't fail registration if email fails
    try {
      const emailHTML = otpEmailTemplate(otp);
      await sendEmail(email, "Verify your email - ChatApp", emailHTML);
      
      res.status(201).json({
        success: true,
        message: "OTP sent to your email",
        user: user.toPublicJSON(),
      });
    } catch (emailError) {
      console.error('[AuthController] Failed to send email, but user registered:', emailError.message);
      // Registration succeeded even if email failed
      res.status(201).json({
        success: true,
        message: "Registration successful but email failed. Please use resend OTP or contact support.",
        user: user.toPublicJSON(),
      });
    }
  } catch (error) {

    if (req.file && req.file.filename) {
      await deleteFromCloudinary(req.file.filename);
    }

    res.status(500).json({
      success: false,
      message: "Registration failed",
    });
  }
};

export const verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and OTP",
      });
    }

    const user = await User.findOne({ email }).select("+otp +otpExpiry");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.isVerified) {
      return res.status(400).json({
        success: false,
        message: "Email already verified",
      });
    }

    if (!user.otp || !user.otpExpiry) {
      return res.status(400).json({
        success: false,
        message: "No OTP found. Please request a new one",
      });
    }

    if (user.otpExpiry < Date.now()) {
      return res.status(400).json({
        success: false,
        message: "OTP expired. Please request a new one",
      });
    }

    const isValidOTP = await compareOTP(otp, user.otp);

    if (!isValidOTP) {
      return res.status(400).json({
        success: false,
        message: "Invalid OTP",
      });
    }

    user.isVerified = true;
    user.otp = undefined;
    user.otpExpiry = undefined;
    await user.save();

    const token = generateJWT(user._id);

    res.json({
      success: true,
      message: "Email verified successfully",
      token,
      user: user.toPublicJSON(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "OTP verification failed",
    });
  }
};

export const resendOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Please provide email",
      });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.isVerified) {
      return res.status(400).json({
        success: false,
        message: "Email already verified",
      });
    }

    const otp = generateOTP();
    const hashedOTP = await hashOTP(otp);
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

    user.otp = hashedOTP;
    user.otpExpiry = otpExpiry;
    await user.save();

    const emailHTML = otpEmailTemplate(otp);
    await sendEmail(email, "Verify your email - ChatApp", emailHTML);

    res.json({
      success: true,
      message: "New OTP sent",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to resend OTP",
    });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and password",
      });
    }

    const user = await User.findOne({ email }).select("+password");

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,
        message: "Please verify your email first",
      });
    }

    const isPasswordValid = await user.comparePassword(password);

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    user.isOnline = true;
    user.lastSeen = new Date();
    await user.save();

    const token = generateJWT(user._id);

    res.json({
      success: true,
      message: "Login successful",
      token,
      user: user.toPublicJSON(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Login failed",
    });
  }
};

export const getMe = async (req, res) => {
  try {
    res.json({
      success: true,
      user: req.user.toPublicJSON(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to get user data",
    });
  }
};

export const logout = async (req, res) => {
  try {
    // Update user status to offline
    req.user.isOnline = false;
    req.user.lastSeen = new Date();
    await req.user.save();

    res.json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Logout failed",
    });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const { name, status } = req.body;
    const user = req.user;

    // Handle avatar upload if provided
    if (req.file) {
      user.avatar = req.file.path;
    }

    // Validate name if provided
    if (name !== undefined) {
      if (!name || name.trim() === "") {
        return res.status(400).json({
          success: false,
          message: "Name cannot be empty",
        });
      }

      if (name.length < 2 || name.length > 50) {
        return res.status(400).json({
          success: false,
          message: "Name must be between 2 and 50 characters",
        });
      }

      user.name = name.trim();
    }

    // Validate status if provided
    if (status !== undefined) {
      if (status && status.length > 200) {
        return res.status(400).json({
          success: false,
          message: "Status cannot exceed 200 characters",
        });
      }

      user.status = status ? status.trim() : "Hey there! I am using Chat App";
    }

    await user.save();

    res.json({
      success: true,
      message: "Profile updated successfully",
      user: user.toPublicJSON(),
    });
  } catch (error) {

    if (req.file && req.file.filename) {
      await deleteFromCloudinary(req.file.filename);
    }

    res.status(500).json({
      success: false,
      message: "Failed to update profile",
    });
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Please provide email",
      });
    }

    const user = await User.findOne({ email });

    if (!user || !user.isVerified) {
      return res.json({
        success: true,
        message: "Reset link sent to email",
      });
    }

    const resetToken = generateResetToken();
    const hashedToken = hashToken(resetToken);
    const resetExpiry = new Date(Date.now() + 15 * 60 * 1000);

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpiry = resetExpiry;
    await user.save();

    const emailHTML = resetPasswordEmailTemplate(resetToken);
    await sendEmail(email, "Reset Password - ChatApp", emailHTML);

    res.json({
      success: true,
      message: "Reset link sent to email",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to send reset link",
    });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({
        success: false,
        message: "Please provide new password",
      });
    }

    // Password strength validation
    const passwordValidation = validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: passwordValidation.message,
      });
    }

    const hashedToken = hashToken(token);

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpiry: { $gt: Date.now() },
    }).select("+resetPasswordToken +resetPasswordExpiry");

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token",
      });
    }

    user.password = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpiry = undefined;
    await user.save();

    res.json({
      success: true,
      message: "Password reset successful",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Password reset failed",
    });
  }
};

// @desc    Get all users (for starting new chats)
// @route   GET /api/users
// @access  Private
export const getAllUsers = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    
    // Get all verified users except current user
    const users = await User.find({
      _id: { $ne: currentUserId },
      isVerified: true
    }).select('name avatar isOnline lastSeen status');

    res.status(200).json({
      success: true,
      data: users,
      count: users.length
    });
  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users'
    });
  }
};

// @desc    Add FCM token
// @route   POST /api/auth/fcm-token
// @access  Private
export const addFCMToken = async (req, res) => {
  try {
    const { token, deviceInfo } = req.body;
    const userId = req.user._id;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "FCM token is required",
      });
    }

    const result = await NotificationService.addFCMToken(userId, token, deviceInfo);

    if (result.success) {
      res.json({
        success: true,
        message: "FCM token added successfully",
      });
    } else {
      res.status(400).json({
        success: false,
        message: result.error || "Failed to add FCM token",
      });
    }
  } catch (error) {
    console.error("Add FCM token error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to add FCM token",
    });
  }
};

// @desc    Remove FCM token
// @route   DELETE /api/auth/fcm-token
// @access  Private
export const removeFCMToken = async (req, res) => {
  try {
    const { token } = req.body;
    const userId = req.user._id;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "FCM token is required",
      });
    }

    const result = await NotificationService.removeFCMToken(userId, token);

    if (result.success) {
      res.json({
        success: true,
        message: "FCM token removed successfully",
      });
    } else {
      res.status(400).json({
        success: false,
        message: result.error || "Failed to remove FCM token",
      });
    }
  } catch (error) {
    console.error("Remove FCM token error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to remove FCM token",
    });
  }
};

// @desc    Update FCM token activity
// @route   PUT /api/auth/fcm-token/activity
// @access  Private
export const updateTokenActivity = async (req, res) => {
  try {
    const { token } = req.body;
    const userId = req.user._id;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "FCM token is required",
      });
    }

    const result = await NotificationService.updateTokenActivity(userId, token);

    if (result.success) {
      res.json({
        success: true,
        message: "Token activity updated successfully",
      });
    } else {
      res.status(400).json({
        success: false,
        message: result.error || "Failed to update token activity",
      });
    }
  } catch (error) {
    console.error("Update token activity error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update token activity",
    });
  }
};

// Export all authentication functions
export default {
  forgotPassword,
  resetPassword,
  register, // existing function
  verifyOTP, // existing function
  resendOTP, // existing function
  login, // existing function
  getMe, // existing function
  logout, // existing function
  updateProfile, // existing function
  getAllUsers, // new function
  addFCMToken, // FCM token management
  removeFCMToken, // FCM token management
  updateTokenActivity, // FCM token management
};
