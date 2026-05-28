import crypto from 'crypto';
import bcrypt from 'bcryptjs';

export const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

export const hashOTP = async (otp) => {
  return bcrypt.hash(otp, 12);
};

export const compareOTP = async (candidateOTP, hashedOTP) => {
  return bcrypt.compare(candidateOTP, hashedOTP);
};

export const generateResetToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

export const hashToken = (token) => {
  return crypto.createHash('sha256').update(token).digest('hex');
};
