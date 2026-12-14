import { Router } from "express";
import { body, matchedData, validationResult } from "express-validator";
import { isObjectIdOrHexString } from "mongoose";
import { DEPARTMENT_ROLES, User } from "../mongoose/schema/users.mjs";
import { hashPassword, PASSWORD_RULE, validPassword } from "../util/helper.mjs";
import { isAuthenticated, requireRoles } from "../middleware/auth.mjs";
import authRouter, { changePassword } from "./auth.mjs";
import profileImageRouter from "./profileImage.mjs";

const router = Router();
const adminFields = ["department", "jobRole", "deviceUserId"];
const directoryFields = "-username -email -emailVerifiedAt";

function validRole(department, jobRole) {
    return typeof department === "string" && Object.hasOwn(DEPARTMENT_ROLES, department) &&
        DEPARTMENT_ROLES[department].includes(jobRole);
}

function validateDetails(data) {
    for (const field of ["name", "username"]) {
        if (Object.hasOwn(data, field) && (typeof data[field] !== "string" || !data[field].trim())) {
            return `Enter a valid ${field}.`;
        }
    }
    if (data.age != null && data.age !== "" &&
        (!["number", "string"].includes(typeof data.age) || !/^\d+$/.test(String(data.age)) ||
            Number(data.age) < 16 || Number(data.age) > 100)) {
        return "Age must be a whole number between 16 and 100.";
    }
    if (data.phoneNumber != null && data.phoneNumber !== "" &&
        (typeof data.phoneNumber !== "string" || !/^\d{10}$/.test(data.phoneNumber.trim()))) {
        return "Phone must be 10 digits.";
    }
    if (data.address != null && typeof data.address !== "string") return "Enter a valid address.";
    if (data.deviceUserId != null &&
        (typeof data.deviceUserId !== "string" || data.deviceUserId.trim().length > 32)) {
        return "ZKTeco user ID must be text up to 32 characters.";
    }
    return null;
}

const registration = [
    body("name").isString().withMessage("Enter a name."),
    body("username").isString().withMessage("Enter a username."),
    body("email").isString().bail().trim().isEmail().withMessage("Enter a valid email address.").toLowerCase(),
    body("age").optional(),
    body("address").optional(),
    body("phoneNumber").optional(),
    body("deviceUserId").optional(),
    body("password").custom(validPassword).withMessage(PASSWORD_RULE),
    body("department").isString().withMessage("Choose a department."),
    body("jobRole").custom((role, { req }) => validRole(req.body.department, role))
        .withMessage("Choose a valid job role for the department."),
];

router.use(["/auth", "/login", "/logout", "/me", "/register", "/users"], (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
router.use(authRouter, profileImageRouter);

router.param("id", (req, res, next, id) => {
    if (!isObjectIdOrHexString(id)) return res.status(400).json({ message: "Invalid user ID." });
    next();
});

router.post("/register", isAuthenticated, requireRoles("Admin"), registration, async (req, res) => {
    const error = validationResult(req).array()[0];
    if (error) return res.status(400).json({ message: error.msg });
    const data = matchedData(req);
    const message = validateDetails(data);
    if (message) return res.status(400).json({ message });
    data.password = await hashPassword(data.password);
    const user = await User.create(data);
    const result = user.toJSON();
    delete result.username;
    res.status(201).json(result);
});

router.get("/users", isAuthenticated, async (req, res) => {
    res.json(await User.find().select(directoryFields));
});

router.get("/users/:id", isAuthenticated, async (req, res) => {
    const user = await User.findById(req.params.id).select(directoryFields);
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json(user);
});

router.patch("/users/:id", isAuthenticated, async (req, res) => {
    const { upType, data } = req.body ?? {};
    if (upType === "updatePassword") return changePassword(req, res);
    if (upType !== "updateDetails" || !data || typeof data !== "object" || Array.isArray(data)) {
        return res.status(400).json({ message: "Unsupported user update." });
    }

    const isAdmin = req.user.jobRole === "Admin";
    const isSelf = req.user.id === req.params.id;
    if (!isAdmin && !isSelf) {
        return res.status(403).json({ message: "You can only update your own profile." });
    }
    const user = isSelf ? req.user : await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found." });

    const changed = (key) => Object.hasOwn(data, key) && data[key] !== user[key];
    if (!isAdmin && adminFields.some(changed)) {
        return res.status(403).json({ message: "You do not have permission to change employee details." });
    }
    if ((changed("department") || changed("jobRole")) && !validRole(
        Object.hasOwn(data, "department") ? data.department : user.department,
        Object.hasOwn(data, "jobRole") ? data.jobRole : user.jobRole
    )) {
        return res.status(400).json({ message: "Invalid job role for the selected department." });
    }

    const allowed = ["name", "age", "phoneNumber", "address"];
    if (isAdmin) allowed.push(...adminFields);
    if (!user.emailVerifiedAt) allowed.push("username");
    const updates = Object.fromEntries(allowed.filter((key) => Object.hasOwn(data, key))
        .map((key) => [key, data[key]]));
    const message = validateDetails(updates);
    if (message) return res.status(400).json({ message });
    if (!Object.keys(updates).length) {
        return res.status(400).json({ message: "No editable fields were submitted." });
    }

    // A verified login email must never be overwritten by a stale profile form.
    const filter = { _id: user._id };
    if (Object.hasOwn(updates, "username")) filter.emailVerifiedAt = null;
    const updated = await User.findOneAndUpdate(filter, { $set: updates }, {
        returnDocument: "after",
        runValidators: true,
    });
    if (!updated) return res.status(409).json({ message: "The account changed. Refresh and try again." });
    res.json(updated);
});

router.delete("/users/:id", isAuthenticated, requireRoles("Admin"), async (req, res) => {
    const deleted = await User.findByIdAndDelete(req.params.id).select("_id");
    if (!deleted) return res.status(404).json({ message: "User not found." });
    res.json({ message: "Deleted successfully.", id: deleted.id });
});

router.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === 11000) {
        const field = error.keyPattern?.email ? "email address" : "username";
        return res.status(409).json({ message: `This ${field} is already in use.` });
    }
    if (error.name === "ValidationError" || error.name === "CastError") {
        return res.status(400).json({ message: "Please check the submitted account details." });
    }
    console.error("Account request failed.", error.name);
    return res.status(500).json({ message: "Could not complete the account request." });
});

export default router;
