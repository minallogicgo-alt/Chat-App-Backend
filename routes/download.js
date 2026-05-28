


import express from 'express';
import { authenticate } from '../middleware/auth.js';
import Message from '../models/Message.js';

const router = express.Router();

// Download file from message
router.get('/message/:messageId', authenticate, async (req, res) => {
    try {
        const { messageId } = req.params;
        const userId = req.user._id;
        const isPreview = req.query.preview === 'true';

        // Find message and verify user has access
        const message = await Message.findById(messageId).populate('chat');

        if (!message) {
            return res.status(404).json({
                success: false,
                message: 'Message not found'
            });
        }

        if (!message.media || !message.media.url) {
            return res.status(404).json({
                success: false,
                message: 'No file associated with this message'
            });
        }

        // Check if user is participant in the chat
        const chat = message.chat;
        const isParticipant = chat.participants.some(
            p => p.user.toString() === userId.toString()
        );

        if (!isParticipant) {
            return res.status(403).json({
                success: false,
                message: 'Access denied'
            });
        }

        // Set proper headers for file download
        const fileUrl = message.media.url;
        const fileName = message.media.originalname || 'download';
        const mimeType = message.media.mimetype || 'application/octet-stream';

        // Determine Content-Disposition based on preview mode
        // 'inline' allows the browser to display the file (e.g., PDF in iframe)
        // 'attachment' forces a download dialog
        const disposition = isPreview ? 'inline' : 'attachment';

        // For Cloudinary URLs, proxy the download to avoid authentication issues
        if (fileUrl.includes('cloudinary')) {
            try {
                console.log('Proxying Cloudinary file:', fileUrl);
                console.log('Expected MIME type:', mimeType);
                console.log('Preview mode:', isPreview);
                console.log('Original file size:', message.media.size);

                // Build the Cloudinary fetch URL
                // For raw resources (PDF, docs), ensure we get the actual file
                let fetchUrl = fileUrl;

                // If the URL doesn't have fl_attachment and it's a raw resource,
                // Cloudinary may serve it with wrong content type or as a redirect.
                // We fetch it as-is and validate the response.

                // Fetch the file from Cloudinary with proper headers
                const response = await fetch(fetchUrl, {
                    headers: {
                        'Accept': '*/*'
                    },
                    redirect: 'follow' // Follow any Cloudinary redirects
                });

                if (!response.ok) {
                    throw new Error(`Cloudinary fetch failed: ${response.status} ${response.statusText}`);
                }

                // Get the actual content type from Cloudinary response
                const cloudinaryContentType = response.headers.get('content-type') || '';
                const cloudinarySize = response.headers.get('content-length');
                console.log('Cloudinary content-type:', cloudinaryContentType);
                console.log('Cloudinary content-length:', cloudinarySize);

                // Convert to buffer properly (CRITICAL for binary files)
                const arrayBuffer = await response.arrayBuffer();
                const buffer = Buffer.from(arrayBuffer);

                console.log('Buffer created, size:', buffer.length);

                // Validate: if Cloudinary returned HTML instead of the actual file,
                // the PDF is likely being served incorrectly
                if (mimeType === 'application/pdf' && cloudinaryContentType.includes('text/html')) {
                    console.warn('Cloudinary returned HTML instead of PDF! Trying with fl_attachment...');

                    // Retry with fl_attachment flag to force raw file download from Cloudinary
                    const encodedFileName = encodeURIComponent(fileName);
                    const retryUrl = fileUrl.includes('?')
                        ? `${fileUrl}&fl_attachment=${encodedFileName}`
                        : `${fileUrl}?fl_attachment=${encodedFileName}`;

                    const retryResponse = await fetch(retryUrl, {
                        headers: { 'Accept': '*/*' },
                        redirect: 'follow'
                    });

                    if (retryResponse.ok) {
                        const retryBuffer = Buffer.from(await retryResponse.arrayBuffer());
                        console.log('Retry buffer size:', retryBuffer.length);

                        // Verify this is actually a PDF (PDF files start with %PDF)
                        const header = retryBuffer.slice(0, 5).toString('ascii');
                        if (header.startsWith('%PDF')) {
                            console.log('✅ Retry got valid PDF file');
                            res.setHeader('Content-Type', 'application/pdf');
                            res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
                            res.setHeader('Content-Length', retryBuffer.length);
                            res.setHeader('Cache-Control', 'public, max-age=3600');
                            res.end(retryBuffer);
                            return;
                        }
                    }

                    // If retry also fails, fall through to redirect
                    throw new Error('Cloudinary serving HTML instead of PDF binary');
                }

                // Validate sizes match (warning only, don't block)
                if (message.media.size && buffer.length !== message.media.size) {
                    console.warn(`Size mismatch! Expected: ${message.media.size}, Got: ${buffer.length}`);
                }

                // For PDFs, validate the file starts with %PDF magic bytes
                if (mimeType === 'application/pdf') {
                    const header = buffer.slice(0, 5).toString('ascii');
                    if (!header.startsWith('%PDF')) {
                        console.warn('Downloaded file does not start with %PDF magic bytes!');
                        console.warn('First 100 bytes:', buffer.slice(0, 100).toString('utf8'));
                    }
                }

                // Set headers BEFORE sending
                res.setHeader('Content-Type', mimeType);
                res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
                res.setHeader('Content-Length', buffer.length);
                res.setHeader('Cache-Control', 'public, max-age=3600');

                // Send complete buffer using res.end() (not res.send())
                res.end(buffer);

                console.log('✅ File sent successfully, size:', buffer.length);
                return;

            } catch (error) {
                console.error('Cloudinary proxy error:', error);
                // Fallback to redirect with proper disposition
                const encodedFileName = encodeURIComponent(fileName);
                if (isPreview) {
                    // For preview, redirect to direct Cloudinary URL (without fl_attachment)
                    return res.redirect(fileUrl);
                } else {
                    // For download, add fl_attachment flag
                    const downloadUrl = fileUrl.includes('?')
                        ? `${fileUrl}&fl_attachment=${encodedFileName}`
                        : `${fileUrl}?fl_attachment=${encodedFileName}`;
                    return res.redirect(downloadUrl);
                }
            }
        }

        // For other URLs, proxy the download
        try {
            const response = await fetch(fileUrl);
            if (!response.ok) {
                throw new Error('Failed to fetch file');
            }

            // Set headers
            res.setHeader('Content-Type', mimeType);
            res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
            const contentLength = response.headers.get('Content-Length');
            if (contentLength) {
                res.setHeader('Content-Length', contentLength);
            }

            // Stream the file
            response.body.pipe(res);
        } catch (error) {
            console.error('File proxy error:', error);
            // Fallback to redirect
            return res.redirect(fileUrl);
        }

    } catch (error) {
        console.error('Download error:', error);
        res.status(500).json({
            success: false,
            message: 'Download failed',
            error: error.message
        });
    }
});

export default router;
