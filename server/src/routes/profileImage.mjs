import { Router } from "express";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { rateLimit } from "express-rate-limit";
import { isAuthenticated } from "../middleware/auth.mjs";
import {
    detectProfileImageFormat,
    MAX_PROFILE_IMAGE_SIZE_BYTES,
} from "../util/profileImage.mjs";

const router = Router();

const PROFILE_IMAGE_MIME_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
]);

const profileImageLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => String(req.session.userId),
    message: { message: "Too many profile photo uploads. Try again later." },
});

const profileImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_PROFILE_IMAGE_SIZE_BYTES,
        files: 1,
    },
    fileFilter: (_req, file, callback) => {
        if (!PROFILE_IMAGE_MIME_TYPES.has(file.mimetype)) {
            callback(new Error("Choose a JPEG, PNG, or WebP image."));
            return;
        }
        callback(null, true);
    },
});

function configureCloudinary(req, res, next) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

    if (!cloudName || !apiKey || !apiSecret) {
        return res.status(503).json({
            message: "Profile photo uploads are not configured. Contact support.",
        });
    }

    cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
    });
    next();
}

function receiveProfileImage(req, res, next) {
    profileImageUpload.single("profileImage")(req, res, (error) => {
        if (!error) {
            next();
            return;
        }

        if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({
                message: "Profile photos must be 5 MB or smaller.",
            });
        }

        return res.status(400).json({
            message: error.message || "Could not read the profile photo.",
        });
    });
}

router.post(
    "/users/me/profile-image",
    isAuthenticated,
    profileImageLimiter,
    configureCloudinary,
    receiveProfileImage,
    async (req, res) => {
        if (!req.file) {
            return res.status(400).json({ message: "Choose a profile photo to upload." });
        }

        const format = detectProfileImageFormat(req.file);
        if (!format) {
            return res.status(400).json({
                message: "The selected file is not a valid JPEG, PNG, or WebP image.",
            });
        }

        const user = req.user;
        let uploadedImage;
        try {
            uploadedImage = await new Promise((resolve, reject) => {
                const stream = cloudinary.uploader.upload_stream(
                    {
                        folder: "ming-led/profile-images",
                        public_id: `user-${req.session.userId}`,
                        resource_type: "image",
                        allowed_formats: [format],
                        overwrite: true,
                        invalidate: true,
                        transformation: [
                            {
                                width: 512,
                                height: 512,
                                crop: "fill",
                                gravity: "auto",
                                quality: "auto",
                            },
                        ],
                    },
                    (error, result) => {
                        if (error) {
                            reject(error);
                            return;
                        }
                        if (!result?.secure_url) {
                            reject(new Error("Cloudinary did not return a secure image URL."));
                            return;
                        }
                        resolve(result);
                    }
                );
                stream.end(req.file.buffer);
            });
        } catch (error) {
            console.error("Cloudinary profile photo upload failed:", error.message);
            return res.status(502).json({ message: "Could not upload your profile photo." });
        }

        user.imageUrl = uploadedImage.secure_url;
        try {
            await user.save({ validateModifiedOnly: true });
        } catch (error) {
            console.error("Could not save the uploaded profile photo:", error.message);
            return res.status(500).json({
                message: "The photo uploaded, but could not be saved to your profile.",
            });
        }

        return res.status(200).json({
            message: "Profile photo updated successfully.",
            imageUrl: user.imageUrl,
        });
    }
);

export default router;
