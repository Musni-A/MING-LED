import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { endSession, isAuthenticated, saveSession } from "../middleware/auth.mjs";
import { User } from "../mongoose/schema/users.mjs";
import { comparePassword, hashPassword, PASSWORD_RULE, validPassword } from "../util/helper.mjs";
import passwordRecovery from "./passwordRecovery.mjs";
import verification from "./verification.mjs";

const router = Router();
const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many sign-in attempts. Try again in 15 minutes." },
});

router.use(passwordRecovery, verification);

router.post("/login", loginLimit, async (req, res, next) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || !username.trim() || typeof password !== "string" || !password) {
        return res.status(400).json({ message: "Enter your username or verified email and password." });
    }
    const identifier = username.trim();
    const user = await User.findOne({
        deactivatedAt: null,
        username: identifier.includes("@") ? identifier.toLowerCase() : identifier,
    }).select("password authVersion");

    if (!user || !(await comparePassword(password, user.password))) {
        return res.status(401).json({ message: "Invalid username or password." });
    }
    await new Promise((resolve, reject) => {
        req.session.regenerate((error) => error ? reject(error) : resolve());
    });
    req.session.userId = user.id;
    req.session.authVersion = user.authVersion;
    await saveSession(req);
    // Recheck access after password verification in case the account changed during login.
    next();
}, isAuthenticated, (req, res) => {
    const sendUser = req.user.toJSON();
    delete sendUser.username;
    res.json({ message: "Login successful", sendUser, loggedIn: true });
});

router.post("/logout", async (req, res) => {
    await endSession(req, res);
    res.json({ message: "Logged out successfully." });
});

router.get("/me", isAuthenticated, (req, res) => res.json(req.user));

export async function changePassword(req, res) {
    const { user, session } = req;
    if (user.id !== req.params.id) {
        return res.status(403).json({ message: "You can only change your own password." });
    }
    const authorization = session.passwordChangeAuthorization;
    if (!authorization || authorization.userId !== user.id ||
        authorization.email !== user.email || !(authorization.expiresAt > Date.now())) {
        delete session.passwordChangeAuthorization;
        return res.status(403).json({
            code: "PASSWORD_OTP_REQUIRED",
            message: "Verify the code sent to your email before changing your password.",
        });
    }
    const { currentPassword, newPassword } = req.body.data ?? {};
    if (!validPassword(newPassword)) {
        return res.status(400).json({ message: PASSWORD_RULE });
    }
    const credentials = await User.findOne({ _id: user._id, deactivatedAt: null }).select("+password +authVersion");
    if (typeof currentPassword !== "string" || !credentials ||
        credentials.authVersion !== user.authVersion ||
        !(await comparePassword(currentPassword, credentials.password))) {
        return res.status(401).json({ message: "Current password is incorrect." });
    }

    const updated = await User.findOneAndUpdate(
        { _id: user._id, deactivatedAt: null, password: credentials.password, email: authorization.email },
        {
            $set: { password: await hashPassword(newPassword) },
            $inc: { authVersion: 1 },
            $unset: { resetTokenHash: 1, resetExpiresAt: 1 },
        },
        { runValidators: true, returnDocument: "after" }
    ).select("+authVersion");
    if (!updated) {
        return res.status(409).json({ message: "Your account changed. Verify your password again." });
    }
    // Keep this verified session, invalidate the rest and discard pending challenges.
    session.authVersion = updated.authVersion;
    delete session.passwordChangeAuthorization;
    delete session.emailVerificationChallenge;
    await saveSession(req);
    return res.json({ message: "Password changed successfully." });
}

export default router;
