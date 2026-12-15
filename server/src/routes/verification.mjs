import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { body, matchedData, validationResult } from "express-validator";
import { User } from "../mongoose/schema/users.mjs";
import { comparePassword } from "../util/helper.mjs";
import { sendOtpEmail } from "../util/email.mjs";
import { generateOtp, hashOtp, verifyOtp } from "../util/otp.mjs";
import { isAuthenticated, saveSession } from "../middleware/auth.mjs";

const router = Router();
const sessionLocks = new Map();

function reloadSession(req) {
    return new Promise((resolve, reject) => {
        req.session.reload((error) => (error ? reject(error) : resolve()));
    });
}

async function withSessionLock(req, fn) {
    const key = req.sessionID;
    const previous = sessionLocks.get(key) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(async () => {
        await reloadSession(req);
        return fn();
    });
    sessionLocks.set(key, current);
    try {
        return await current;
    } finally {
        if (sessionLocks.get(key) === current) {
            sessionLocks.delete(key);
        }
    }
}

const OTP_LIFETIME_MS = 10 * 60 * 1000;
const OTP_SEND_WINDOW_MS = 15 * 60 * 1000;
const OTP_SEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_SENDS = 5;
const OTP_MAX_ATTEMPTS = 5;
const PASSWORD_CHANGE_AUTH_MS = 5 * 60 * 1000;

const otpSendLimiter = rateLimit({
    windowMs: OTP_SEND_WINDOW_MS,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many verification code requests. Try again later." },
});

const otpVerifyLimiter = rateLimit({
    windowMs: OTP_SEND_WINDOW_MS,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many verification attempts. Try again later." },
});

const emailOtpValidation = [
    body("email")
        .isString().bail().trim().isEmail()
        .withMessage("Enter a valid email address.")
        .bail()
        .toLowerCase(),
    body("currentPassword").isString().notEmpty().withMessage("Enter your current password."),
];

const passwordOtpRequestValidation = [
    body("currentPassword").isString().notEmpty().withMessage("Enter your current password."),
];

const otpVerificationValidation = [
    body("otp").isString().bail().matches(/^\d{6}$/).withMessage("Enter the six-digit verification code."),
];

function hasValidationErrors(req, res) {
    const result = validationResult(req);
    if (result.isEmpty()) return false;

    res.status(400).json({
        message: result.array()[0].msg,
    });
    return true;
}

function maskEmail(email) {
    const [local, domain] = email.split("@");
    return `${local.charAt(0)}***@${domain}`;
}

async function findSessionUser(req, res) {
    const user = await User.findOne({ _id: req.session.userId, deactivatedAt: null }).select("+password");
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

router.post(
    "/users/me/email-otp",
    isAuthenticated,
    otpSendLimiter,
    emailOtpValidation,
    async (req, res) => {
        if (hasValidationErrors(req, res)) return;

        try {
            await withSessionLock(req, async () => {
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
            await withSessionLock(req, async () => {
                const challenge = await getValidChallenge(req, res, {
                    key: "emailVerificationChallenge",
                    purpose: "email-verification",
                    otp: req.body.otp,
                });
                if (!challenge) return;

                const user = req.user;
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

                const verified = await User.findOneAndUpdate(
                    { _id: user._id, deactivatedAt: null, email: user.email ?? null },
                    {
                        $set: { email: challenge.email, username: challenge.email, emailVerifiedAt: new Date() },
                        $unset: { resetTokenHash: 1, resetExpiresAt: 1 },
                    },
                    { returnDocument: "after", runValidators: true }
                );
                if (!verified) {
                    return res.status(409).json({ message: "Your email changed. Request a new code." });
                }

                delete req.session.emailVerificationChallenge;
                delete req.session.passwordChangeChallenge;
                delete req.session.passwordChangeAuthorization;
                await saveSession(req);

                res.status(200).json({
                    message: "Email verified. You can now sign in with this email address.",
                    email: verified.email,
                    emailVerifiedAt: verified.emailVerifiedAt,
                    username: verified.username,
                });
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
            await withSessionLock(req, async () => {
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
            await withSessionLock(req, async () => {
                const challenge = await getValidChallenge(req, res, {
                    key: "passwordChangeChallenge",
                    purpose: "password-change",
                    otp: req.body.otp,
                });
                if (!challenge) return;

                const user = req.user;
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
                    email: user.email,
                    expiresAt: Date.now() + PASSWORD_CHANGE_AUTH_MS,
                };
                await saveSession(req);

                res.status(200).json({
                    message: "Email verified. You can now update your password.",
                    expiresInSeconds: PASSWORD_CHANGE_AUTH_MS / 1000,
                });
            });
        } catch (error) {
            console.error("Password code verification failed:", error.message);
            res.status(500).json({ message: "Could not verify the password code." });
        }
    }
);

export default router;
