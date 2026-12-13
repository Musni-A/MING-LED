import { User } from "../mongoose/schema/users.mjs";

export const isAuthenticated = (req, res, next) => {
    if (!req.session || !req.session.userId) {
        return res.status(401).json({
            message: "You have been logged out. Please log in again.",
            code: "SESSION_EXPIRED",
            loggedIn: false
        });
    }
    next();
};

export function requireRoles(...allowedRoles) {
    return async (req, res, next) => {
        try {
            const user = await User.findById(req.session.userId)
                .select("jobRole")
                .lean();

            if (!user) {
                return res.status(401).json({
                    message: "Your account could not be found. Please sign in again.",
                });
            }

            if (!allowedRoles.includes(user.jobRole)) {
                return res.status(403).json({
                    message: "You do not have permission to perform this action.",
                });
            }

            return next();
        } catch (error) {
            console.error("Could not verify user permissions:", error.message);
            return res.status(500).json({
                message: "Could not verify user permissions.",
            });
        }
    };
}