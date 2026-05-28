import { transporter } from '../config/nodemailer.js';

export const sendEmail = async (to, subject, html) => {
  try {
    const mailOptions = {
      from: process.env.EMAIL_USER,
      to,
      subject,
      html
    };

    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error('Error sending email:', error);
    throw error;
  }
};

export const otpEmailTemplate = (otp) => {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>OTP Verification</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          background-color: #f4f4f4;
          margin: 0;
          padding: 20px;
        }
        .container {
          max-width: 600px;
          margin: 0 auto;
          background-color: white;
          padding: 30px;
          border-radius: 10px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        .header {
          text-align: center;
          margin-bottom: 30px;
        }
        .app-name {
          font-size: 32px;
          font-weight: bold;
          color: #4a90e2;
          margin-bottom: 10px;
        }
        .otp-box {
          background-color: #4a90e2;
          color: white;
          padding: 20px;
          border-radius: 10px;
          text-align: center;
          margin: 30px 0;
        }
        .otp-code {
          font-size: 36px;
          font-weight: bold;
          letter-spacing: 5px;
        }
        .expiry-text {
          text-align: center;
          color: #666;
          margin: 20px 0;
        }
        .warning {
          text-align: center;
          color: #e74c3c;
          font-size: 14px;
          margin-top: 30px;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <div class="app-name">ChatApp</div>
        </div>
        
        <div class="otp-box">
          <div class="otp-code">${otp}</div>
        </div>
        
        <div class="expiry-text">
          This OTP expires in 10 minutes
        </div>
        
        <div class="warning">
          If you didn't request this, ignore this email
        </div>
      </div>
    </body>
    </html>
  `;
};

export const resetPasswordEmailTemplate = (token) => {
  // For testing, point to backend API. In production, change to CLIENT_URL
  const resetUrl = `http://localhost:8082/api/auth/reset-password/${token}`;
  
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Reset Password</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          background-color: #f4f4f4;
          margin: 0;
          padding: 20px;
        }
        .container {
          max-width: 600px;
          margin: 0 auto;
          background-color: white;
          padding: 30px;
          border-radius: 10px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        .header {
          text-align: center;
          margin-bottom: 30px;
        }
        .app-name {
          font-size: 32px;
          font-weight: bold;
          color: #4a90e2;
          margin-bottom: 10px;
        }
        .reset-button {
          display: inline-block;
          background-color: #4a90e2;
          color: white;
          padding: 15px 30px;
          text-decoration: none;
          border-radius: 5px;
          font-size: 18px;
          font-weight: bold;
          margin: 30px 0;
          text-align: center;
        }
        .expiry-text {
          text-align: center;
          color: #666;
          margin: 20px 0;
        }
        .warning {
          text-align: center;
          color: #e74c3c;
          font-size: 14px;
          margin-top: 30px;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <div class="app-name">ChatApp</div>
        </div>
        
        <div style="text-align: center;">
          <a href="${resetUrl}" class="reset-button">Reset Password</a>
        </div>
        
        <div class="expiry-text">
          This link expires in 15 minutes
        </div>
        
        <div class="warning">
          If you didn't request this, ignore this email
        </div>
      </div>
    </body>
    </html>
  `;
};
