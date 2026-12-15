import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import ZKTeco from "zkteco";

import { isAuthenticated, requireRoles } from "../middleware/auth.mjs";
import { Attendance, AttendanceSyncCode } from "../mongoose/schema/attendance.mjs";
import { User } from "../mongoose/schema/users.mjs";
import {
    attendanceSummary,
    buildAttendanceRows,
    mergePhonePunches,
    getDateInTimeZone,
    isValidAttendanceDate,
} from "../util/attendance.mjs";

const router = Router();

let deviceClient;
let deviceConnection;

function deviceSettings() {
    const deviceIp = process.env.ZKTECO_DEVICE_IP?.trim();
    const devicePort = Number(process.env.ZKTECO_DEVICE_PORT || 4370);


    if (!deviceIp) {
        const error = new Error("ZKTeco device IP is not configured.");
        error.statusCode = 503;
        throw error;
    }
    if (!Number.isInteger(devicePort) || devicePort < 1 || devicePort > 65535) {
        const error = new Error("ZKTeco device port configuration is invalid.");
        error.statusCode = 503;
        throw error;
    }

    return { deviceIp, devicePort };
}

async function getConnectedDevice(deviceIp, devicePort) {
    if (deviceClient) return deviceClient;
    if (deviceConnection) return deviceConnection;

    deviceConnection = (async () => {
        const client = new ZKTeco([{ deviceIp, devicePort: String(devicePort) }]);
        await client.connectAll();
        const connectedIps = await client.getAllConnectedIps();

        if (!connectedIps.includes(deviceIp)) {
            throw new Error("The ZKTeco device could not be reached.");
        }

        deviceClient = client;
        return client;
    })();

    try {
        return await deviceConnection;
    } catch (error) {
        deviceConnection = null;
        throw error;
    }
}

const admin = [isAuthenticated, requireRoles("Admin")];
const getTimeZone = () => process.env.ATTENDANCE_TIME_ZONE?.trim() || "Asia/Kolkata";
const codeHash = (code) => createHash("sha256").update(code).digest("hex");
const invalidDate = { message: "Choose a valid attendance date in YYYY-MM-DD format." };
const invalidCode = { message: "The sync code is invalid, used or expired. Create a new code in Attendance." };
const limit = rateLimit({
    windowMs: 10 * 60_000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many sync requests. Try again in 10 minutes." },
});

router.use("/attendance", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

function savedRows(date) {
    return Attendance.find({ date }).sort({ deviceUserId: 1 }).select("-_id -__v -createdAt").lean();
}

// A clock can upload earlier shifts after an account has been deactivated.
function attendanceEmployees(date, timeZone, deviceUserId) {
    return User.find({
        deviceUserId,
        $or: [
            { deactivatedAt: null },
            { $expr: { $gte: [
                { $dateToString: { date: "$deactivatedAt", format: "%Y-%m-%d", timezone: timeZone } },
                date,
            ] } },
        ],
    }).select("name department deviceUserId").lean();
}

async function saveRows(rows, date, timeZone, source) {
    const records = rows.filter((row) => row.deviceUserId);
    if (!records.length) return;
    await Attendance.bulkWrite(records.map((row) => ({
        updateOne: {
            filter: { date, deviceUserId: row.deviceUserId },
            update: { $set: { ...row, date, timeZone, source } },
            upsert: true,
        },
    })));
}

router.post("/attendance/android-code", admin, limit, async (req, res) => {
    const date = req.body?.date;
    if (typeof date !== "string" || !isValidAttendanceDate(date)) return res.status(400).json(invalidDate);
    const code = date.replaceAll("-", "") + "-" + randomBytes(8).toString("hex").toUpperCase();
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await AttendanceSyncCode.create({
        _id: codeHash(code), date, expiresAt, admin: req.user._id, authVersion: req.user.authVersion,
    });
    res.status(201).json({ code, date, expiresAt });
});

function validPunch(punch) {
    return Array.isArray(punch) && punch.length === 2 &&
        typeof punch[0] === "string" && /^[\w.-]{1,32}$/.test(punch[0]) &&
        typeof punch[1] === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(punch[1]);
}

// The phone has a one-use, date-scoped grant. It never receives the admin session.
router.post("/attendance/android-sync", limit, async (req, res) => {
    const token = req.get("Authorization")?.match(/^Bearer (\d{8}-[A-F0-9]{16})$/)?.[1];
    if (!token) return res.status(401).json(invalidCode);
    const { date, punches } = req.body ?? {};
    if (typeof date !== "string" || !isValidAttendanceDate(date) ||
        !Array.isArray(punches) || !punches.length || punches.length > 15000 || !punches.every(validPunch)) {
        return res.status(400).json({ message: "Choose a date with valid clock punches and retry." });
    }
    const grant = await AttendanceSyncCode.findOneAndDelete({
        _id: codeHash(token), date, expiresAt: { $gt: new Date() },
    });
    if (!grant) return res.status(401).json(invalidCode);
    const adminUser = await User.findOne({ _id: grant.admin, deactivatedAt: null }).select("jobRole +authVersion");
    if (adminUser?.jobRole !== "Admin" || adminUser.authVersion !== grant.authVersion) {
        return res.status(403).json(invalidCode);
    }

    const timeZone = getTimeZone();
    const [employees, saved] = await Promise.all([
        attendanceEmployees(date, timeZone, { $exists: true, $nin: ["", null] }),
        savedRows(date),
    ]);
    const rows = mergePhonePunches({ date, timeZone, employees, saved, punches });
    await saveRows(rows, date, timeZone, "android");
    const { present, unmatched } = attendanceSummary(date, timeZone, rows).totals;
    res.json({ date, present, unmatched, message: "Attendance saved. Refresh the Attendance page." });
});

function savedSummary(date, timeZone, rows) {
    if (!rows.length) {
        return attendanceSummary(date, timeZone, [], "saved", new Date());
    }
    const latest = rows.reduce((a, b) => a.updatedAt > b.updatedAt ? a : b);
    const source = rows.some((row) => row.source === "android") ? "android" : "saved";
    return attendanceSummary(date, latest.timeZone || timeZone, rows, source, latest.updatedAt);
}

async function closeDeviceClient(client) {
    if (!client) return;
    try {
        await client.disconnect?.();
    } catch {
        // Ignore teardown failures after a timeout or network drop.
    }
}

async function readClock({ deviceIp, devicePort }) {
    const device = await getConnectedDevice(deviceIp, devicePort);
    const deviceUsers = await device.getUsers(deviceIp);
    const logs = await device.getAttendances(deviceIp);
    if (!Array.isArray(deviceUsers) || !Array.isArray(logs)) {
        throw new Error("Clock did not return attendance records.");
    }
    return { deviceUsers, logs };
}

let reading;
function readOnce(settings) {
    if (!reading) {
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error("Clock timed out.")), 12000);
        });
        reading = Promise.race([readClock(settings), timeout]).finally(() => {
            clearTimeout(timer);
            reading = null;
        });
    }
    return reading;
}

router.get("/attendance", admin, async (req, res) => {
    const timeZone = getTimeZone();
    const date = req.query.date ?? getDateInTimeZone(new Date(), timeZone);
    if (typeof date !== "string" || !isValidAttendanceDate(date)) return res.status(400).json(invalidDate);

    const saved = await savedRows(date);
    if (saved.some((row) => row.source === "android")) {
        return res.json(savedSummary(date, timeZone, saved));
    }

    let clock;
    try {
        clock = await readOnce(deviceSettings());
    } catch (error) {
        const client = deviceClient;
        deviceClient = null;
        deviceConnection = null;
        void closeDeviceClient(client);
        if (saved.length) return res.json(savedSummary(date, timeZone, saved));
        return res.status(error.statusCode || 502).json({
            message: "The server can't reach the clock and no punches are saved for this date. Sync from Android on the clock's Wi-Fi.",
        });
    }

    const { deviceUsers, logs } = clock;
    const deviceIds = deviceUsers.map((user) => String(user.userId ?? user.deviceUserId ?? "").trim()).filter(Boolean);
    const employees = await attendanceEmployees(date, timeZone, { $in: deviceIds });
    const rows = buildAttendanceRows({ deviceUsers, logs, employees, date, timeZone });
    // A phone upload may have completed while the server was waiting for the clock.
    if (await Attendance.exists({ date, source: "android" })) {
        return res.json(savedSummary(date, timeZone, await savedRows(date)));
    }
    if (saved.length && !rows.some((row) => row.punches.length) && saved.some((row) => row.punches.length)) {
        return res.json(savedSummary(date, timeZone, saved));
    }
    await saveRows(rows, date, timeZone, "device");
    return res.json(attendanceSummary(date, timeZone, rows, "device", new Date()));
});

router.use("/attendance", (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    console.error("Attendance operation failed.", error.name);
    res.status(500).json({ message: "Could not access attendance data. Try again with a new sync code." });
});

export default router;
