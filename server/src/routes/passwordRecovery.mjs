import { randomBytes, createHash } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { body, validationResult } from "express-validator";
import { clientOrigin } from "../config.mjs";
import { User } from "../mongoose/schema/users.mjs";
import { revokeUserSessions } from "../middleware/auth.mjs";
import { sendPasswordResetNotice, sendResetEmail } from "../util/email.mjs";
import { hashPassword, PASSWORD_RULE, validPassword } from "../util/helper.mjs";

const router = Router();
const LINK_MINUTES = 15;
const RESEND_DELAY_MS = 60_000;
const verifiedEmailRequired = {
    code: "EMAIL_NOT_VERIFIED",
    message: "This email isn't verified for password recovery. Check the address or contact your administrator.",
};
const invalidLink = {
    code: "INVALID_RESET_LINK",
    message: "This link is invalid or has expired. Request a new link.",
};

function digest(token) {
    return createHash("sha256").update(token).digest("hex");
}

const limit = (count) => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: count,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many requests. Try again in 15 minutes." },
});

async function issueLink(email) {
    const token = randomBytes(32).toString("hex");
    const resetTokenHash = digest(token);
    const resetExpiresAt = new Date(Date.now() + LINK_MINUTES * 60_000);
    // Claim the send slot and replace any older link in one write.
    const user = await User.findOneAndUpdate(
        {
            email,
            deactivatedAt: null,
            emailVerifiedAt: { $ne: null },
            $or: [
                { resetExpiresAt: null },
                { resetExpiresAt: { $lte: new Date(resetExpiresAt.getTime() - RESEND_DELAY_MS) } },
            ],
        },
        { $set: { resetTokenHash, resetExpiresAt } },
        { projection: { _id: 1 }, timestamps: false }
    );
    if (!user) return;

    // The fragment stays in the browser when it loads the reset page.
    const link = new URL("/reset-password", clientOrigin);
    link.hash = new URLSearchParams({ token }).toString();
    try {
        // await sendResetEmail(email, link.href, LINK_MINUTES);
    } catch (error) {
        await User.updateOne(
            { _id: user._id, resetTokenHash },
            { $unset: { resetTokenHash: 1, resetExpiresAt: 1 } },
            { timestamps: false }
        );
        throw error;
    }
}

router.post("/auth/forgot-password", limit(10),
    body("email").isString().bail().trim().isEmail().toLowerCase(),
    async (req, res) => {
        if (!validationResult(req).isEmpty()) {
            return res.status(400).json({ message: "Enter a valid email address." });
        }
        const { email } = req.body;
        // Check eligibility separately so the resend cooldown never looks like an unverified email.
        const verified = await User.exists({ email, deactivatedAt: null, emailVerifiedAt: { $ne: null } });
        if (!verified) return res.status(400).json(verifiedEmailRequired);

        if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM) {
            return res.status(503).json({ message: "Email delivery is temporarily unavailable." });
        }
        void issueLink(email).catch((error) => {
            console.error("Could not issue a password reset link.", error.code || error.name);
        });
        res.status(202).json({ message: "Check your inbox and spam folder for the reset link." });
    }
);

router.post("/auth/reset-password", limit(20), async (req, res) => {
    const { token, newPassword } = req.body ?? {};
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
        return res.status(400).json(invalidLink);
    }
    if (!validPassword(newPassword)) {
        return res.status(400).json({ message: PASSWORD_RULE });
    }
    const password = await hashPassword(newPassword);
    // Only one concurrent request can match the same unexpired token.
    const user = await User.findOneAndUpdate(
        {
            resetTokenHash: digest(token),
            deactivatedAt: null,
            resetExpiresAt: { $gt: new Date() },
            emailVerifiedAt: { $ne: null },
        },
        {
            $set: { password },
            $inc: { authVersion: 1 },
            $unset: { resetTokenHash: 1, resetExpiresAt: 1 },
        },
        { runValidators: true, projection: { email: 1 } }
    );
    if (!user) return res.status(400).json(invalidLink);

    await revokeUserSessions(user._id);
    void sendPasswordResetNotice(user.email).catch(() => {
        console.error("Could not deliver password reset notification.");
    });
    res.json({ message: "Password updated. Sign in with your new password." });
});

export default router;
