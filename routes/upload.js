import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { messageUpload } from '../middleware/upload.js';
import { deleteFromCloudinary } from '../middleware/upload.js';

const router = express.Router();

// Upload file for chat messages
router.post('/', authenticate, messageUpload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'No file provided'
            });
        }

        // Return file information
        const fileData = {
            success: true,
            url: req.file.path, // Cloudinary URL
            filename: req.file.filename,
            originalname: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size,
            resource_type: req.file.resource_type || 'auto'
        };

        res.json(fileData);
    } catch (error) {
        console.error('Upload error:', error);
        
        // Delete file from Cloudinary if upload failed
        if (req.file && req.file.filename) {
            await deleteFromCloudinary(req.file.filename);
        }

        res.status(500).json({
            success: false,
            message: 'File upload failed',
            error: error.message
        });
    }
});

// Delete uploaded file
router.delete('/:filename', authenticate, async (req, res) => {
    try {
        const { filename } = req.params;
        
        if (!filename) {
            return res.status(400).json({
                success: false,
                message: 'Filename is required'
            });
        }

        await deleteFromCloudinary(filename);
        
        res.json({
            success: true,
            message: 'File deleted successfully'
        });
    } catch (error) {
        console.error('Delete error:', error);
        res.status(500).json({
            success: false,
            message: 'File deletion failed',
            error: error.message
        });
    }
});

export default router;
