import { Router } from "express";
import ZKTeco from "zkteco";

import { isAuthenticated } from "../middleware/auth.mjs";
import { Attendance } from "../mongoose/schema/attendance.mjs";
import { User } from "../mongoose/schema/users.mjs";
import {
    buildAttendanceRows,
    getDateInTimeZone,
    isValidAttendanceDate,
} from "../util/attendance.mjs";

const router = Router();

let deviceClient;
let deviceConnection;

async function requireAdministrator(req, res, next) {
    try {
        const user = await User.findById(req.session.userId).select("jobRole").lean();
        if (user?.jobRole !== "Admin") {
            return res.status(403).json({ message: "Administrator access is required." });
        }
        return next();
    } catch (error) {
        console.error("Could not verify attendance access:", error.message);
        return res.status(500).json({ message: "Could not verify attendance access." });
    }
}

function deviceSettings() {
    const deviceIp = process.env.ZKTECO_DEVICE_IP?.trim();
    const devicePort = Number(process.env.ZKTECO_DEVICE_PORT || 4370);
    const timeZone = process.env.ATTENDANCE_TIME_ZONE?.trim() || "Asia/Kolkata";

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

    try {
        new Intl.DateTimeFormat("en", { timeZone });
    } catch {
        const error = new Error("Attendance time zone configuration is invalid.");
        error.statusCode = 503;
        throw error;
    }

    return { deviceIp, devicePort, timeZone };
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

router.get("/attendance", isAuthenticated, requireAdministrator, async (req, res) => {
    let settings;
    try {
        settings = deviceSettings();
    } catch (error) {
        return res.status(error.statusCode || 503).json({ message: error.message });
    }

    const date = req.query.date || getDateInTimeZone(new Date(), settings.timeZone);
    if (typeof date !== "string" || !isValidAttendanceDate(date)) {
        return res.status(400).json({
            message: "Choose a valid attendance date in YYYY-MM-DD format.",
        });
    }

    try {
        const device = await getConnectedDevice(settings.deviceIp, settings.devicePort);
        const deviceUsers = await device.getUsers(settings.deviceIp);
        const logs = await device.getAttendances(settings.deviceIp);

        if (!Array.isArray(deviceUsers) || !Array.isArray(logs)) {
            throw new Error("The ZKTeco device did not return its users and attendance logs.");
        }

        const deviceIds = [...new Set(
            deviceUsers
                .map((user) => String(user.userId ?? user.deviceUserId ?? "").trim())
                .filter(Boolean)
        )];
        const employees = deviceIds.length
            ? await User.find({ deviceUserId: { $in: deviceIds } })
                .select("name department deviceUserId")
                .lean()
            : [];
        const rows = buildAttendanceRows({
            deviceUsers,
            logs,
            employees,
            date,
            timeZone: settings.timeZone,
        });
        const attendanceRecords = rows.filter((row) => row.deviceUserId);

        if (attendanceRecords.length > 0) {
            try {
                await Attendance.bulkWrite(attendanceRecords.map((row) => ({
                    updateOne: {
                        filter: { date, deviceUserId: row.deviceUserId },
                        update: {
                            $set: {
                                ...row,
                                date,
                                timeZone: settings.timeZone,
                            },
                        },
                        upsert: true,
                    },
                })));
            } catch (error) {
                console.error("Could not save ZKTeco attendance:", error.message);
                return res.status(500).json({
                    message: "Could not save attendance records to the database.",
                });
            }
        }

        const present = rows.filter((row) => row.status !== "No attendance").length;

        return res.status(200).json({
            date,
            timeZone: settings.timeZone,
            device: { connected: true },
            totals: {
                deviceUsers: rows.length,
                present,
                onBreak: rows.filter((row) => row.status === "On break").length,
                checkedOut: rows.filter((row) => row.status === "Checked out").length,
                noAttendance: rows.filter((row) => row.status === "No attendance").length,
                unmatched: rows.filter((row) => row.mappingStatus === "unmatched").length,
            },
            rows,
        });
    } catch (error) {
        console.error("Could not load ZKTeco attendance:", error.message);
        return res.status(502).json({
            message: "Could not read users and attendance logs from the ZKTeco device.",
        });
    }
});

export default router;
