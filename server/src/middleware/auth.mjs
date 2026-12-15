import { cookieOptions, sessionName } from "../config.mjs";
import { User } from "../mongoose/schema/users.mjs";

export function saveSession(req) {
    return new Promise((resolve, reject) => {
        req.session.save((error) => error ? reject(error) : resolve());
    });
}

export function endSession(req, res) {
    return new Promise((resolve, reject) => {
        req.session.destroy((error) => {
            if (error) return reject(error);
            res.clearCookie(sessionName, cookieOptions);
            resolve();
        });
    });
}

export async function revokeUserSessions(userId) {
    // connect-mongo stores the session as JSON. Match the exact, server-issued ObjectId.
    try {
        await User.db.collection("sessions").deleteMany({
            session: { $regex: `"userId":"${userId.toHexString()}"` },
        });
    } catch (error) {
        // The account status and authVersion still block access if cleanup fails.
        console.error("Could not remove revoked sessions.", error.name);
    }
}

export async function isAuthenticated(req, res, next) {
    try {
        const user = req.session?.userId
            ? await User.findOne({ _id: req.session.userId, deactivatedAt: null }).select("+authVersion")
            : null;
        // Sessions issued before versioning are valid until the first password change.
        if (!user || user.authVersion !== (req.session.authVersion ?? 0)) {
            if (req.session?.userId) await endSession(req, res);
            return res.status(401).json({
                message: "Your session expired. Please sign in again.",
                code: "SESSION_EXPIRED",
                loggedIn: false,
            });
        }
        req.user = user;
        return next();
    } catch {
        return res.status(500).json({ message: "Could not verify your session." });
    }
}

export function requireRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!allowedRoles.includes(req.user?.jobRole)) {
            return res.status(403).json({ message: "You do not have permission to perform this action." });
        }
        return next();
    };
}
