import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import http from 'http';
import dotenv from 'dotenv';
import { initializeSocket } from './socket/socketHandler.js';

import connectDB, { closeDBConnection } from './config/database.js';
import { config } from './config/config.js';
import router from './router.js';

dotenv.config();

const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
const io = initializeSocket(server);

app.disable('x-powered-by');

// Security middleware
app.use(helmet({
  contentSecurityPolicy: false,
}));

app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:5500',
    'http://127.0.0.1:5500',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://localhost:5173',
    'http://127.0.0.1:5173'
  ],
  credentials: true
}));

// Request logging
app.use(morgan('combined'));

// Body parsing with error handling
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check
app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv || 'development'
  });
});

// API Routes
app.use('/api/auth', router.authRoute);
app.use('/api/chat', router.chatRoutes);
app.use('/api/message', router.messageRoutes);
app.use('/api/users', router.userRoutes);
app.use('/api/message-status', router.messageStatusRoutes);
app.use('/api/upload', router.uploadRoutes);
app.use('/api/download', router.downloadRoutes);
app.use('/api/test-cloudinary', router.testCloudinaryRoutes);
app.use('/api', router.reactionRoutes);

// 404 handler - must be after all routes
app.use((req, res, next) => {
  const error = new Error('Route not found');
  error.statusCode = 404;
  next(error);
});

// Error handler - must be last
app.use((err, req, res, next) => {
  console.error(err);

  let error = { ...err };
  error.message = err.message;

  if (err.name === 'CastError') {
    error = { message: 'Resource not found', statusCode: 404 };
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    error = { 
      message: `${field.charAt(0).toUpperCase() + field.slice(1)} already exists`, 
      statusCode: 400 
    };
  }

  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map(val => val.message).join(', ');
    error = { message, statusCode: 400 };
  }

  res.status(error.statusCode || 500).json({
    success: false,
    message: error.message || 'Server Error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

app.set('io', io);

// Startup validation
const validateStartupPrerequisites = async () => {
  if (!config.mongodbUri) {
    throw new Error('MONGODB_URI is missing in environment variables');
  }
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET is missing in environment variables');
  }
};

// Graceful shutdown
const shutdown = async (signal) => {
  console.log(`Received ${signal}. Starting graceful shutdown...`);

  try {
    await closeDBConnection();
    
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) return reject(error);
        resolve();
      });
    });

    console.log('Graceful shutdown completed.');
    process.exit(0);
  } catch (error) {
    console.error(`Graceful shutdown failed: ${error.message}`);
    process.exit(1);
  }
};

// Bootstrap function
const bootstrap = async () => {
  await validateStartupPrerequisites();
  await connectDB();

  server.listen(config.port || 5000, () => {
    console.log(`Server running in ${config.nodeEnv || 'development'} mode on port ${config.port || 5000}`);
    console.log(`Health check available at http://localhost:${config.port || 5000}/health`);
  });
};

// Start server
bootstrap().catch((error) => {
  console.error(`Startup failed: ${error.message}`);
  process.exit(1);
});

// Process handlers
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err);
  process.exit(1);
});

export default app;