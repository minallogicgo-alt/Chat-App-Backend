import express from 'express';
import { cloudinary } from '../config/cloudinary.js';

const router = express.Router();

// Test Cloudinary configuration and connectivity
router.get('/test', async (req, res) => {
    try {
        console.log('Testing Cloudinary configuration...');
        
        // Check environment variables
        const config = {
            cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
            api_key: process.env.CLOUDINARY_API_KEY,
            api_secret: process.env.CLOUDINARY_API_SECRET
        };
        
        console.log('Cloudinary config:', {
            cloud_name: config.cloud_name ? 'set' : 'missing',
            api_key: config.api_key ? 'set' : 'missing',
            api_secret: config.api_secret ? 'set' : 'missing'
        });
        
        // Test Cloudinary API connectivity
        const result = await cloudinary.api.ping();
        
        res.json({
            success: true,
            message: 'Cloudinary is properly configured and connected',
            config: {
                cloud_name: config.cloud_name ? 'configured' : 'missing',
                api_key: config.api_key ? 'configured' : 'missing',
                api_secret: config.api_secret ? 'configured' : 'missing'
            },
            ping: result
        });
        
    } catch (error) {
        console.error('Cloudinary test failed:', error);
        res.status(500).json({
            success: false,
            message: 'Cloudinary configuration error',
            error: error.message,
            config: {
                cloud_name: process.env.CLOUDINARY_CLOUD_NAME ? 'configured' : 'missing',
                api_key: process.env.CLOUDINARY_API_KEY ? 'configured' : 'missing',
                api_secret: process.env.CLOUDINARY_API_SECRET ? 'configured' : 'missing'
            }
        });
    }
});

// Test upload a simple text file
router.post('/test-upload', async (req, res) => {
    try {
        // Create a simple test buffer
        const testBuffer = Buffer.from('Hello, this is a test file!', 'utf8');
        
        console.log('Testing Cloudinary upload...');
        
        const result = await new Promise((resolve, reject) => {
            cloudinary.uploader.upload_stream(
                {
                    resource_type: 'raw',
                    folder: 'chat-app/test',
                    public_id: `test-${Date.now()}`,
                    format: 'txt'
                },
                (error, result) => {
                    if (error) reject(error);
                    else resolve(result);
                }
            ).end(testBuffer);
        });
        
        console.log('Test upload successful:', result);
        
        res.json({
            success: true,
            message: 'Test upload successful',
            result: {
                url: result.secure_url,
                public_id: result.public_id,
                resource_type: result.resource_type
            }
        });
        
    } catch (error) {
        console.error('Test upload failed:', error);
        res.status(500).json({
            success: false,
            message: 'Test upload failed',
            error: error.message
        });
    }
});

export default router;
