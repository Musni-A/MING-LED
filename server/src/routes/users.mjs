import { Router } from "express";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { rateLimit } from "express-rate-limit";
import { body, matchedData, validationResult } from "express-validator";
import { User } from "../mongoose/schema/users.mjs";
import { comparePassword, hashPassword } from "../util/helper.mjs";
import { sendOtpEmail } from "../util/email.mjs";
import { generateOtp, hashOtp, verifyOtp } from "../util/otp.mjs";
import { isAuthenticated, requireRoles } from "../middleware/auth.mjs";
import {
    detectProfileImageFormat,
    MAX_PROFILE_IMAGE_SIZE_BYTES,
} from "../util/profileImage.mjs";

const router = Router();

const OTP_LIFETIME_MS = 10 * 60 * 1000;
const OTP_SEND_WINDOW_MS = 15 * 60 * 1000;
const OTP_SEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_SENDS = 5;
const OTP_MAX_ATTEMPTS = 5;
const PASSWORD_CHANGE_AUTH_MS = 5 * 60 * 1000;
const PROFILE_IMAGE_MIME_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
]);
const DEPARTMENT_ROLES = {
    Admin: ["Admin"],
    "Store-keeper": ["Component-parts-SK", "Finishing-goods-SK"],
    Factory: ["Factory-Staff"],
};

const otpSendLimiter = rateLimit({
    windowMs: OTP_SEND_WINDOW_MS,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many verification code requests. Try again later." },
});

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

const otpVerifyLimiter = rateLimit({
    windowMs: OTP_SEND_WINDOW_MS,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many verification attempts. Try again later." },
});

const userValidation = [
    body('name').notEmpty().withMessage('Pls type your name'),
    body('username').notEmpty().withMessage("Cannot register with username empty"),
    body('email')
        .isEmail()
        .withMessage("A valid email address is required")
        .bail()
        .customSanitizer((value) => value.trim().toLowerCase()),
    body('age').isInt({ min: 16 }).withMessage('Invalid age'),
    body('address').notEmpty().withMessage('Invalid address'),
    body('phoneNumber').notEmpty().withMessage('Invalid Phone Number'),
    body('deviceUserId')
        .optional({ values: 'falsy' })
        .isString()
        .withMessage('ZKTeco user ID must be text')
        .bail()
        .trim()
        .isLength({ max: 32 })
        .withMessage('ZKTeco user ID must be 32 characters or fewer'),
    body('password').notEmpty().withMessage('Invalid password'),
    body('department')
        .isIn(Object.keys(DEPARTMENT_ROLES))
        .withMessage('Invalid department'),
    body('jobRole')
        .isString()
        .withMessage('Invalid job role')
        .bail()
        .custom((jobRole, { req }) => DEPARTMENT_ROLES[req.body.department]?.includes(jobRole))
        .withMessage('Invalid job role for the selected department'),
];

const emailOtpValidation = [
    body("email")
        .isEmail()
        .withMessage("Enter a valid email address.")
        .bail()
        .customSanitizer((value) => value.trim().toLowerCase()),
    body("currentPassword").isString().notEmpty().withMessage("Enter your current password."),
];

const passwordOtpRequestValidation = [
    body("currentPassword").isString().notEmpty().withMessage("Enter your current password."),
];

const otpVerificationValidation = [
    body("otp").matches(/^\d{6}$/).withMessage("Enter the six-digit verification code."),
];

function saveSession(req) {
    return new Promise((resolve, reject) => {
        req.session.save((error) => {
            if (error) reject(error);
            else resolve();
        });
    });
}

function hasValidationErrors(req, res) {
    const result = validationResult(req);
    if (result.isEmpty()) return false;

    res.status(400).json({
        message: result.array()[0].msg,
        errors: result.array(),
    });
    return true;
}

function maskEmail(email) {
    const [local, domain] = email.split("@");
    return `${local.charAt(0)}***@${domain}`;
}

async function findSessionUser(req, res) {
    const user = await User.findById(req.session.userId);
    if (!user) {
        res.status(401).json({ message: "Your account could not be found. Please sign in again." });
        return null;
    }
    return user;
}

function checkOtpSendLimit(req, purpose, res) {
    const now = Date.now();
    const history = req.session.otpSendHistory || {};
    const recent = (history[purpose] || []).filter(
        (sentAt) => Number.isFinite(sentAt) && now - sentAt < OTP_SEND_WINDOW_MS
    );
    const lastSentAt = recent[recent.length - 1];

    if (recent.length >= OTP_MAX_SENDS) {
        res.status(429).json({ message: "Too many verification codes requested. Try again in 15 minutes." });
        return false;
    }

    if (lastSentAt && now - lastSentAt < OTP_SEND_COOLDOWN_MS) {
        const retryAfter = Math.ceil((OTP_SEND_COOLDOWN_MS - (now - lastSentAt)) / 1000);
        res.status(429).json({
            message: `Wait ${retryAfter} seconds before requesting another code.`,
            retryAfter,
        });
        return false;
    }

    history[purpose] = [...recent, now];
    req.session.otpSendHistory = history;
    return true;
}

async function sendOtpChallenge(req, res, { key, purpose, email, userId }) {
    if (!checkOtpSendLimit(req, purpose, res)) return;

    const code = generateOtp();
    req.session[key] = {
        purpose,
        email,
        userId: String(userId),
        otpHash: hashOtp(code),
        expiresAt: Date.now() + OTP_LIFETIME_MS,
        attempts: 0,
    };

    await saveSession(req);

    try {
        await sendOtpEmail(email, code, purpose);
    } catch (error) {
        delete req.session[key];
        await saveSession(req);
        console.error("Email OTP delivery failed:", error.message);
        const status = error.code === "EMAIL_CONFIG_ERROR" ? 503 : 502;
        const message =
            status === 503
                ? "Email delivery is not configured. Contact an administrator."
                : "Could not send the verification email. Please try again later.";
        res.status(status).json({ message });
        return;
    }

    res.status(200).json({
        message: "Verification code sent.",
        maskedEmail: maskEmail(email),
        expiresInSeconds: OTP_LIFETIME_MS / 1000,
    });
}

async function getValidChallenge(req, res, { key, purpose, otp }) {
    const challenge = req.session[key];
    if (
        !challenge ||
        !Number.isFinite(challenge.expiresAt) ||
        challenge.expiresAt <= Date.now() ||
        !challenge.otpHash
    ) {
        delete req.session[key];
        await saveSession(req);
        res.status(410).json({ message: "The verification code expired. Request a new code." });
        return null;
    }

    if (challenge.purpose !== purpose) {
        delete req.session[key];
        await saveSession(req);
        res.status(400).json({ message: "Request a new verification code." });
        return null;
    }

    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
        delete req.session[key];
        await saveSession(req);
        res.status(429).json({ message: "Too many incorrect codes. Request a new code." });
        return null;
    }

    if (!verifyOtp(otp, challenge.otpHash)) {
        challenge.attempts += 1;
        if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
            delete req.session[key];
            await saveSession(req);
            res.status(429).json({ message: "Too many incorrect codes. Request a new code." });
        } else {
            await saveSession(req);
            res.status(400).json({
                message: "The verification code is incorrect.",
                attemptsRemaining: OTP_MAX_ATTEMPTS - challenge.attempts,
            });
        }
        return null;
    }

    return challenge;
}
// 🔐 LOGIN (no passport)
router.post('/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ message: "Username or verified email and password are required." });
    }

    try {
        const loginIdentifier = String(username).trim();
        const normalizedIdentifier = loginIdentifier.includes("@")
            ? loginIdentifier.toLowerCase()
            : loginIdentifier;
        const user = await User.findOne({ username: normalizedIdentifier });
        if (!user) {
            return res.status(401).json({ message: "Invalid username or password" });
        }

        // 2. ✅ CHECK PASSWORD FIRST (before any session work)
        const isMatch = await comparePassword(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ message: "Invalid username or password" });
        }

        // 3. Now regenerate session (only for valid users)
        req.session.regenerate((err) => {
            if (err) {
                console.error("Session regeneration error:", err);
                return res.status(500).json({ message: "Session error" });
            }

            // 4. Store user info
            req.session.userId = user._id.toString();
            req.session.name = user.name;

            // 5. Save session
            req.session.save(async (err) => {
                if (err) {
                    console.error("Session save error:", err);
                    return res.status(500).json({ message: "Session save failed" });
                }
                try {
                    const sendUser = await User.findById(user._id)
                        .select("-password -username");

                    return res.status(200).json({
                        message: "Login successful",
                        sendUser,
                        loggedIn: true
                    });
                } catch (findErr) {
                    console.error("Find user error:", findErr);
                    return res.status(500).json({ message: "Server error" });
                }
            });
        });

    } catch (err) {
        return res.status(500).json({ message: 'Server error', error: err.message });
    }
});

// 🚪 LOGOUT
router.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ message: "Logout failed" });
        res.clearCookie('sessionId'); // must match cookie name in session config
        res.json({ message: "Logged out successfully" });
    });
});

// 👤 GET CURRENT USER (protected route example)
router.get('/me', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ message: "Not logged in" });
    }
    try {
        const user = await User.findById(req.session.userId).select('-password');
        if (!user) return res.status(404).json({ message: "User not found" });
        res.json(user);
    } catch (err) {
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

router.post(
    "/users/me/email-otp",
    isAuthenticated,
    otpSendLimiter,
    emailOtpValidation,
    async (req, res) => {
        if (hasValidationErrors(req, res)) return;

        try {
            const user = await findSessionUser(req, res);
            if (!user) return;

            const { email, currentPassword } = matchedData(req);
            if (!(await comparePassword(currentPassword, user.password))) {
                return res.status(401).json({ message: "Current password is incorrect." });
            }

            if (user.email === email && user.emailVerifiedAt) {
                return res.status(409).json({ message: "This email address is already verified." });
            }

            const emailInUse = await User.exists({
                email,
                _id: { $ne: user._id },
            });
            if (emailInUse) {
                return res.status(409).json({ message: "This email address is already in use." });
            }

            const usernameInUse = await User.exists({
                username: email,
                _id: { $ne: user._id },
            });
            if (usernameInUse) {
                return res.status(409).json({
                    code: "EMAIL_LOGIN_CONFLICT",
                    message: "This email address is already another user's username. Contact an administrator to resolve the conflict.",
                });
            }

            await sendOtpChallenge(req, res, {
                key: "emailVerificationChallenge",
                purpose: "email-verification",
                email,
                userId: user._id,
            });
        } catch (error) {
            console.error("Email verification request failed:", error.message);
            res.status(500).json({ message: "Could not start email verification." });
        }
    }
);

router.post(
    "/users/me/email-otp/verify",
    isAuthenticated,
    otpVerifyLimiter,
    otpVerificationValidation,
    async (req, res) => {
        if (hasValidationErrors(req, res)) return;

        try {
            const challenge = await getValidChallenge(req, res, {
                key: "emailVerificationChallenge",
                purpose: "email-verification",
                otp: req.body.otp,
            });
            if (!challenge) return;

            const user = await findSessionUser(req, res);
            if (!user) return;
            if (challenge.userId !== String(user._id)) {
                delete req.session.emailVerificationChallenge;
                await saveSession(req);
                return res.status(403).json({ message: "Request a new verification code." });
            }

            const emailInUse = await User.exists({
                email: challenge.email,
                _id: { $ne: user._id },
            });
            if (emailInUse) {
                delete req.session.emailVerificationChallenge;
                await saveSession(req);
                return res.status(409).json({ message: "This email address is already in use." });
            }

            const usernameInUse = await User.exists({
                username: challenge.email,
                _id: { $ne: user._id },
            });
            if (usernameInUse) {
                delete req.session.emailVerificationChallenge;
                await saveSession(req);
                return res.status(409).json({
                    code: "EMAIL_LOGIN_CONFLICT",
                    message: "This email address is already another user's username. Contact an administrator to resolve the conflict.",
                });
            }

            user.email = challenge.email;
            user.emailVerifiedAt = new Date();
            user.username = challenge.email;
            await user.save();

            delete req.session.emailVerificationChallenge;
            delete req.session.passwordChangeChallenge;
            delete req.session.passwordChangeAuthorization;
            await saveSession(req);

            res.status(200).json({
                message: "Email verified. You can now sign in with this email address.",
                email: user.email,
                emailVerifiedAt: user.emailVerifiedAt,
                username: user.username,
            });
        } catch (error) {
            if (error.code === 11000 && error.keyPattern?.email) {
                return res.status(409).json({ message: "This email address is already in use." });
            }
            if (error.code === 11000 && error.keyPattern?.username) {
                return res.status(409).json({
                    code: "EMAIL_LOGIN_CONFLICT",
                    message: "This email address is already another user's username. Contact an administrator to resolve the conflict.",
                });
            }
            console.error("Email verification failed:", error.message);
            res.status(500).json({ message: "Could not verify the email address." });
        }
    }
);

router.post(
    "/users/me/password-otp",
    isAuthenticated,
    otpSendLimiter,
    passwordOtpRequestValidation,
    async (req, res) => {
        if (hasValidationErrors(req, res)) return;

        try {
            const user = await findSessionUser(req, res);
            if (!user) return;

            const { currentPassword } = matchedData(req);
            if (!(await comparePassword(currentPassword, user.password))) {
                return res.status(401).json({ message: "Current password is incorrect." });
            }

            if (!user.email || !user.emailVerifiedAt) {
                return res.status(409).json({
                    code: "EMAIL_NOT_VERIFIED",
                    message: "Verify an email address on your profile before changing your password.",
                });
            }

            delete req.session.passwordChangeAuthorization;
            await sendOtpChallenge(req, res, {
                key: "passwordChangeChallenge",
                purpose: "password-change",
                email: user.email,
                userId: user._id,
            });
        } catch (error) {
            console.error("Password change code request failed:", error.message);
            res.status(500).json({ message: "Could not start password verification." });
        }
    }
);

router.post(
    "/users/me/password-otp/verify",
    isAuthenticated,
    otpVerifyLimiter,
    otpVerificationValidation,
    async (req, res) => {
        if (hasValidationErrors(req, res)) return;

        try {
            const challenge = await getValidChallenge(req, res, {
                key: "passwordChangeChallenge",
                purpose: "password-change",
                otp: req.body.otp,
            });
            if (!challenge) return;

            const user = await findSessionUser(req, res);
            if (!user) return;
            if (
                challenge.userId !== String(user._id) ||
                challenge.email !== user.email ||
                !user.emailVerifiedAt
            ) {
                delete req.session.passwordChangeChallenge;
                await saveSession(req);
                return res.status(409).json({ message: "Request a new password verification code." });
            }

            delete req.session.passwordChangeChallenge;
            req.session.passwordChangeAuthorization = {
                userId: String(user._id),
                expiresAt: Date.now() + PASSWORD_CHANGE_AUTH_MS,
            };
            await saveSession(req);

            res.status(200).json({
                message: "Email verified. You can now update your password.",
                expiresInSeconds: PASSWORD_CHANGE_AUTH_MS / 1000,
            });
        } catch (error) {
            console.error("Password code verification failed:", error.message);
            res.status(500).json({ message: "Could not verify the password code." });
        }
    }
);

// 🧾 REGISTER
router.post('/register', isAuthenticated, requireRoles("Admin"), userValidation, async (req, res) => {
    const error = validationResult(req);
    if (!error.isEmpty()) {
        return res.status(400).json({ Error: error.array() });
    }
    try {
        const body = matchedData(req);
        body.password = await hashPassword(body.password);
        const user = new User(body);
        const savedUser = await user.save();
        const sendUser = await User.findById(savedUser._id).select('-password -username');
        res.status(200).json(sendUser);
    } catch (err) {
        if (err.code === 11000 && err.keyPattern?.email) {
            return res.status(409).json({ message: "This email address is already in use." });
        }
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

// Employee directory and profile updates
router.get('/users', isAuthenticated, async (req, res) => {
    try {
        const users = await User.find().select('-password -username -email -emailVerifiedAt');
        res.status(200).json(users);
    } catch (err) {
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});


router.get('/users/:id', isAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select("-password -username -email -emailVerifiedAt");
        if (!user) return res.json({ msg: "User not found" });
        res.status(200).json(user);
    } catch (err) {
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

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

        let user;
        try {
            user = await User.findById(req.session.userId);
        } catch (error) {
            console.error("Could not load the profile for photo upload:", error.message);
            return res.status(500).json({ message: "Could not load your profile." });
        }

        if (!user) {
            return res.status(404).json({ message: "User not found." });
        }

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
            await user.save();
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

router.patch('/users/:id', isAuthenticated, async (req, res) => {
    try {
        const userId = req.params.id;
        const updates = req.body;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ message: "User not found." });

        if (updates.upType === 'updatePassword') {
            if (String(req.session.userId) !== String(user._id)) {
                return res.status(403).json({ message: "You can only change your own password." });
            }

            const authorization = req.session.passwordChangeAuthorization;
            if (
                !authorization ||
                authorization.userId !== String(user._id) ||
                authorization.expiresAt <= Date.now()
            ) {
                delete req.session.passwordChangeAuthorization;
                await saveSession(req);
                return res.status(403).json({
                    code: "PASSWORD_OTP_REQUIRED",
                    message: "Verify the code sent to your email before changing your password.",
                });
            }

            const { currentPassword, newPassword } = updates.data || {};
            if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
                return res.status(400).json({ message: "Current and new passwords are required." });
            }
            if (newPassword.length < 8 || newPassword.length > 128) {
                return res.status(400).json({ message: "New password must be between 8 and 128 characters." });
            }
            if (!(await comparePassword(currentPassword, user.password))) {
                return res.status(401).json({ message: "Current password is incorrect." });
            }

            delete req.session.passwordChangeAuthorization;
            await saveSession(req);

            const hashedPassword = hashPassword(newPassword);
            await User.findByIdAndUpdate(userId, { password: hashedPassword });
            return res.status(200).json({ message: "Password changed successfully." });
        }

        if (updates.upType === 'updateDetails') {
            const isSelf = String(req.session.userId) === String(user._id);
            const requester = await User.findById(req.session.userId)
                .select("jobRole")
                .lean();
            if (!requester) {
                return res.status(401).json({ message: "Your account could not be found. Please sign in again." });
            }
            const isAdmin = requester.jobRole === "Admin";
            if (!isSelf && !isAdmin) {
                return res.status(403).json({ message: "You can only update your own profile." });
            }

            const submittedData = updates.data || {};
            const adminOnlyFields = ["department", "jobRole", "deviceUserId"];
            const changedAdminFields = adminOnlyFields.filter(
                (field) =>
                    Object.hasOwn(submittedData, field) &&
                    String(submittedData[field] ?? "") !== String(user[field] ?? "")
            );
            if (!isAdmin && changedAdminFields.length > 0) {
                return res.status(403).json({ message: "You do not have permission to update employee details." });
            }

            if (isAdmin && (Object.hasOwn(submittedData, "department") || Object.hasOwn(submittedData, "jobRole"))) {
                const department = submittedData.department ?? user.department;
                const jobRole = submittedData.jobRole ?? user.jobRole;
                if (!DEPARTMENT_ROLES[department]?.includes(jobRole)) {
                    return res.status(400).json({ message: "Invalid job role for the selected department." });
                }
            }

            const allowedFields = [
                "name",
                "age",
                "phoneNumber",
                "address",
            ];
            if (isAdmin) allowedFields.push("department", "jobRole", "deviceUserId");
            if (!user.emailVerifiedAt) allowedFields.push("username");
            const profileUpdates = Object.fromEntries(
                allowedFields.filter((field) => Object.hasOwn(submittedData, field))
                    .map((field) => [field, submittedData[field]])
            );
            const updated = await User.findByIdAndUpdate(
                userId,
                profileUpdates,
                { returnDocument: 'after' }
            ).select("-password");
            return res.status(200).json(updated);
        }

        return res.status(400).json({ message: "Unsupported user update type." });
    } catch (err) {
        res.status(500).json({ message: 'Server error', error: err.message });
    }
});

router.delete('/users/:id', isAuthenticated, requireRoles("Admin"), async (req, res) => {
    try {
        const deleteUser = await User.findByIdAndDelete(req.params.id);
        if (!deleteUser) return res.json({ msg: "User not found" });
        return res.json({ msg: "Deleted successfully", deleteUser });
    } catch (err) {
        res.json({ msg: err });
    }
});

export default router;