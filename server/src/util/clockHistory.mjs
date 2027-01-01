import { isDeepStrictEqual } from "node:util";
import { Attendance } from "../mongoose/schema/attendance.mjs";
import { buildAttendanceRows, isValidAttendanceDate } from "./attendance.mjs";

export const clockZone = () => process.env.ATTENDANCE_TIME_ZONE?.trim() || "Asia/Colombo";

function rosterEntries(users) {
    if (!Array.isArray(users) || users.length > 100000) return null;
    const names = new Map();
    for (const user of users) {
        if (!user || !validId(user.userId) || typeof user.name !== "string" || user.name.length > 48) return null;
        names.set(user.userId, user.name.trim());
    }
    return names;
}

function validId(value) {
    return typeof value === "string" && /^[\w.-]{1,32}$/.test(value);
}

// Validate the entire transfer before saving anything. Keep the original PIN
// (including leading zeros), and exactly one occurrence of each local timestamp.
export function parseHistory(payload) {
    const { logs, deviceUsers } = payload ?? {};
    const names = deviceUsers === null ? undefined : rosterEntries(deviceUsers);
    if (names === null || !Array.isArray(logs) || logs.length > 420000) return null;
    const days = new Map();
    let punchCount = 0;
    for (const entry of logs) {
        if (!Array.isArray(entry) || entry.length !== 2) return null;
        const [id, timestamp] = entry;
        if (!validId(id) || typeof timestamp !== "string" ||
            !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(timestamp)) return null;
        const date = timestamp.slice(0, 10);
        if (!days.has(date)) {
            if (!isValidAttendanceDate(date)) return null;
            days.set(date, new Map());
        }
        const day = days.get(date);
        if (!day.has(id)) day.set(id, new Set());
        const times = day.get(id);
        if (!times.has(timestamp)) punchCount++;
        times.add(timestamp);
    }
    return { days, names, punchCount };
}

export async function saveHistory({ days, names }) {
    const timeZone = clockZone();
    const dates = [...days.keys()].sort();
    // Limit round trips and memory on the first full import. A retry after a
    // dropped upload can safely replay any previously completed batch.
    for (let start = 0; start < dates.length; start += 14) {
        const batch = dates.slice(start, start + 14);
        const existing = await Attendance.find({ date: { $in: batch } }).lean();
        const previous = new Map(existing.map(row => [row.date + "/" + row.deviceUserId, row]));
        const writes = [];
        for (const date of batch) {
            const day = days.get(date);
            const deviceUsers = [];
            const logs = [];
            for (const [userId, times] of day) {
                const old = previous.get(date + "/" + userId);
                for (const stamp of old?.punches ?? []) if (stamp.startsWith(date + "T")) times.add(stamp);
                deviceUsers.push({ userId, name: names?.get(userId) ?? old?.deviceName ?? "" });
                for (const recordTime of times) logs.push({ deviceUserId: userId, recordTime });
            }
            const rows = buildAttendanceRows({ date, timeZone, deviceUsers, logs });
            for (const row of rows) {
                const old = previous.get(date + "/" + row.deviceUserId);
                if (old?.source === "device" && old.timeZone === timeZone &&
                    Object.keys(row).every(key => isDeepStrictEqual(old[key], row[key]))) continue;
                writes.push({ updateOne: {
                    filter: { date, deviceUserId: row.deviceUserId },
                    update: { $set: { ...row, date, timeZone, source: "device" } },
                    upsert: true,
                } });
                if (writes.length === 500) await Attendance.bulkWrite(writes.splice(0));
            }
        }
        if (writes.length) await Attendance.bulkWrite(writes);
    }
}

export async function rowsForDate(date, timeZone, sync, activeUserIds) {
    const saved = await Attendance.find({ date, "punches.0": { $exists: true } })
        .select("deviceUserId deviceName punches updatedAt").lean();
    const roster = new Map((sync?.roster ?? []).map(user => [user.userId, user]));
    // A punch may outlive its clock user. Keep the last name read from the K1000.
    const logs = [];
    for (const row of saved) {
        const userId = row.deviceUserId;
        if (!activeUserIds.has(userId)) continue;
        if (!roster.has(userId)) roster.set(userId, { userId, name: row.deviceName });
        for (const recordTime of row.punches ?? []) logs.push({ deviceUserId: userId, recordTime });
    }
    const rows = buildAttendanceRows({
        date, timeZone,
        deviceUsers: [...roster.values()].filter(user => activeUserIds.has(user.userId)),
        logs,
    }).sort((a, b) => a.deviceUserId.localeCompare(b.deviceUserId, "en", { numeric: true }));
    return { rows, hasSaved: saved.length > 0, updated: saved.reduce((last, row) =>
        !last || row.updatedAt > last ? row.updatedAt : last, null) };
}
