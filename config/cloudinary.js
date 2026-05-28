import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import dotenv from 'dotenv';

dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const storage = new CloudinaryStorage({
  cloudinary,
  params: async () => ({
    folder: 'chat-app/avatars',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [
      { width: 200, height: 200, crop: 'fill', gravity: 'face' }
    ]
  })
});

const messageMediaStorage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const docTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain'
    ];

    const videoTypes = [
      'video/mp4',
      'video/quicktime',
      'video/mpeg'
    ];

    let resource_type = 'image';

    if (docTypes.includes(file.mimetype)) {
      resource_type = 'raw';
    } else if (videoTypes.includes(file.mimetype)) {
      resource_type = 'video';
    }

    const safeName = file.originalname
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');

    return {
      folder: 'chat-app/media',
      resource_type,
      public_id: `${Date.now()}-${safeName}`,
      allowed_formats: ['jpg', 'jpeg', 'png', 'webp', 'mp4', 'mov', 'pdf', 'doc', 'docx', 'txt'],
      format: file.mimetype === 'application/pdf' ? 'pdf' : undefined
    };
  }
});

export { cloudinary, storage, messageMediaStorage };