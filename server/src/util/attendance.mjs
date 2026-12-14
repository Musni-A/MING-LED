const EVENT_FIELDS = ["checkIn", "breakOut", "breakIn", "checkOut"];

function normalizeDeviceId(value) {
    return String(value ?? "").trim();
}

function parseZktecoWallClock(value) {
    if (typeof value !== "string") return null;

    const match = value.match(
        /^[A-Za-z]{3} ([A-Za-z]{3})\s+(\d{1,2}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT[+-]\d{4}(?: .*)?$/
    );
    if (!match) return null;

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = months.indexOf(match[1]);
    if (month < 0) return null;

    const [, , dayValue, yearValue, hourValue, minuteValue, secondValue] = match;
    const [day, year, hour, minute, second] = [
        dayValue,
        yearValue,
        hourValue,
        minuteValue,
        secondValue,
    ].map(Number);
    const date = new Date(0);
    date.setUTCFullYear(year, month, day);
    date.setUTCHours(hour, minute, second, 0);
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month ||
        date.getUTCDate() !== day ||
        date.getUTCHours() !== hour ||
        date.getUTCMinutes() !== minute ||
        date.getUTCSeconds() !== second
    ) {
        return null;
    }

    const pad = (part) => String(part).padStart(2, "0");
    const formattedDate = `${year}-${pad(month + 1)}-${pad(day)}`;
    const formattedTime = `${pad(hour)}:${pad(minute)}`;

    return {
        date: formattedDate,
        time: formattedTime,
        sortKey: date.getTime(),
        timestamp: `${formattedDate}T${formattedTime}:${pad(second)}`,
    };
}

function localDateTime(value, formatter) {
    // Android sends the clock's local timestamps without a UTC offset.
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)) {
        return {
            date: value.slice(0, 10),
            time: value.slice(11, 16),
            sortKey: Date.parse(value + "Z"),
            timestamp: value,
        };
    }
    // ZKTeco emits device wall-clock fields with a server-local GMT offset.
    const deviceWallClock = parseZktecoWallClock(value);
    if (deviceWallClock) return deviceWallClock;

    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;

    const values = Object.fromEntries(
        formatter.formatToParts(date).map(({ type, value }) => [type, value])
    );
    const { year, month, day, hour, minute, second } = values;

    return {
        date: `${year}-${month}-${day}`,
        time: `${hour}:${minute}`,
        sortKey: date.getTime(),
        timestamp: `${year}-${month}-${day}T${hour}:${minute}:${second}`,
    };
}

export function buildAttendanceRows({
    deviceUsers,
    logs,
    employees,
    date,
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}) {
    const logsByDeviceId = new Map();
    const employeesByDeviceId = new Map();
    const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    });

    for (const employee of employees) {
        const deviceId = normalizeDeviceId(employee.deviceUserId);
        if (!deviceId) continue;

        const matches = employeesByDeviceId.get(deviceId) || [];
        matches.push(employee);
        employeesByDeviceId.set(deviceId, matches);
    }

    for (const log of logs) {
        const deviceId = normalizeDeviceId(log.deviceUserId ?? log.userId);
        const punch = localDateTime(log.recordTime ?? log.attTime, formatter);
        if (!deviceId || !punch || punch.date !== date) continue;

        const punches = logsByDeviceId.get(deviceId) || [];
        punches.push(punch);
        logsByDeviceId.set(deviceId, punches);
    }

    return deviceUsers.map((deviceUser) => {
        const deviceUserId = normalizeDeviceId(
            deviceUser.userId ?? deviceUser.deviceUserId
        );
        const punches = (logsByDeviceId.get(deviceUserId) || [])
            .sort((first, second) => first.sortKey - second.sortKey);
        const matchingEmployees = employeesByDeviceId.get(deviceUserId) || [];
        const employee = matchingEmployees.length === 1 ? matchingEmployees[0] : null;
        const punchCount = punches.length;
        const status =
            punchCount === 0
                ? "No attendance"
                : punchCount === 2
                  ? "On break"
                  : punchCount >= 4
                    ? "Checked out"
                    : "Working";

        return {
            deviceUserId,
            deviceName: String(deviceUser.name ?? "").trim(),
            employeeName: employee?.name ?? "",
            department: employee?.department ?? "",
            mappingStatus: matchingEmployees.length > 1
                ? "duplicate"
                : employee
                  ? "matched"
                  : "unmatched",
            status,
            checkIn: punches[0]?.time ?? "",
            breakOut: punches[1]?.time ?? "",
            breakIn: punches[2]?.time ?? "",
            checkOut: punches[3]?.time ?? "",
            extraPunches: Math.max(0, punchCount - EVENT_FIELDS.length),
            extraPunchTimes: punches.slice(EVENT_FIELDS.length).map(({ time }) => time),
            punches: punches.map(({ timestamp }) => timestamp),
        };
    });
}

export function getDateInTimeZone(date, timeZone) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}-${values.month}-${values.day}`;
}

export function isValidAttendanceDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function attendanceSummary(date, timeZone, rows, source, syncedAt) {
    const count = (status) => rows.filter((row) => row.status === status).length;
    const noAttendance = count("No attendance");
    return {
        date, timeZone, source, syncedAt,
        device: { connected: source === "device" },
        totals: {
            deviceUsers: rows.length,
            present: rows.length - noAttendance,
            onBreak: count("On break"),
            checkedOut: count("Checked out"),
            noAttendance,
            unmatched: rows.filter((row) => row.mappingStatus === "unmatched").length,
        },
        rows,
    };
}

// The phone only sends PINs and punch times. Employee names and roles stay on the server.
export function mergePhonePunches({ date, timeZone, employees, saved, punches }) {
    const roster = new Map();
    const times = new Map();
    function add(userId, time) {
        if (!roster.has(userId)) roster.set(userId, { userId });
        if (!times.has(userId)) times.set(userId, new Set());
        times.get(userId).add(time);
    }
    for (const employee of employees) {
        const userId = normalizeDeviceId(employee.deviceUserId);
        if (userId) roster.set(userId, { userId });
    }
    for (const row of saved) {
        roster.set(row.deviceUserId, { userId: row.deviceUserId, name: row.deviceName });
        for (const timestamp of row.punches ?? []) {
            if (timestamp.startsWith(date + "T")) add(row.deviceUserId, timestamp.slice(11));
        }
    }
    for (const [id, time] of punches) add(id, time);
    const logs = [];
    for (const [deviceUserId, values] of times) {
        for (const value of values) logs.push({ deviceUserId, recordTime: date + "T" + value });
    }
    return buildAttendanceRows({ date, timeZone, employees, deviceUsers: [...roster.values()], logs });
}
