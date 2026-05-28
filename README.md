# Dynamic Chat System Backend

A real-time chat platform backend built with Node.js, Express, MongoDB, and Socket.IO.

## Features

- **Authentication**: User registration, login, JWT-based authentication
- **Real-time Communication**: Socket.IO for real-time messaging
- **User Management**: Profile management, online status tracking
- **Security**: Password hashing, input validation, CORS protection
- **Modular Architecture**: Clean separation of concerns with controllers, services, and models

## Project Structure

```
Chat-Backend/
├── config/
│   ├── database.js      # Database connection configuration
│   └── config.js        # Application configuration
├── controllers/
│   └── authController.js # Authentication controller
├── middleware/
│   ├── auth.js          # JWT authentication middleware
│   ├── validation.js    # Input validation middleware
│   └── errorHandler.js  # Global error handler
├── models/
│   ├── User.js          # User model
│   ├── Message.js       # Message model
│   └── Chat.js          # Chat model
├── routes/
│   └── auth.js          # Authentication routes
├── services/
│   └── userService.js   # User service layer
├── socket/              # Socket.IO handlers (to be implemented)
├── .env.example         # Environment variables template
├── package.json         # Dependencies and scripts
└── server.js            # Main server file
```

## Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file from the example:
   ```bash
   cp .env.example .env
   ```

4. Update the `.env` file with your configuration:
   - Set your `JWT_SECRET` to a secure random string
   - Update `MONGODB_URI` with your MongoDB connection string
   - Adjust `CORS_ORIGIN` to match your frontend URL

## Running the Application

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
npm start
```

The server will start on port 5000 (or whatever is set in your `.env` file).

## API Endpoints

### Authentication

- `POST /api/auth/register` - Register a new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/profile` - Get user profile (protected)
- `PUT /api/auth/profile` - Update user profile (protected)
- `POST /api/auth/logout` - Logout user (protected)
- `GET /api/auth/search?q=query` - Search users (protected)

### Health Check
- `GET /health` - Server health status

## Socket.IO Events

### Client to Server
- `user:online` - Notify server when user comes online

### Server to Client
- `user:status` - Broadcast user online/offline status changes

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | 5000 |
| `NODE_ENV` | Environment mode | development |
| `JWT_SECRET` | JWT signing secret | (required) |
| `JWT_EXPIRE` | JWT expiration time | 7d |
| `MONGODB_URI` | MongoDB connection string | mongodb://localhost:27017/chat-system |
| `CORS_ORIGIN` | Frontend URL for CORS | http://localhost:3000 |

## Security Features

- Password hashing with bcrypt
- JWT-based authentication
- Input validation and sanitization
- CORS protection
- Helmet.js for security headers
- Rate limiting (can be added)

## Next Steps

To complete the chat system:

1. Implement message controllers and services
2. Create chat management endpoints
3. Implement Socket.IO message handling
4. Add file upload functionality for media sharing
5. Implement read receipts and typing indicators
6. Add group chat functionality
7. Implement content moderation features

## Dependencies

- express - Web framework
- mongoose - MongoDB ODM
- socket.io - Real-time communication
- jsonwebtoken - JWT authentication
- bcryptjs - Password hashing
- cors - CORS handling
- helmet - Security headers
- morgan - HTTP request logger
- dotenv - Environment variable management
