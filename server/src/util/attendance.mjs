const EVENT_FIELDS = ["checkIn", "breakOut", "breakIn", "checkOut"];

function normalizeDeviceId(value) {
    return String(value ?? "").trim();
}

function localDateTime(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");

    return {
        date: `${year}-${month}-${day}`,
        time: `${hours}:${minutes}`,
        sortKey: date.getTime(),
        timestamp: `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`,
    };
}

export function buildAttendanceRows({ deviceUsers, logs, employees, date }) {
    const logsByDeviceId = new Map();
    const employeesByDeviceId = new Map();

    for (const employee of employees) {
        const deviceId = normalizeDeviceId(employee.deviceUserId);
        if (!deviceId) continue;

        const matches = employeesByDeviceId.get(deviceId) || [];
        matches.push(employee);
        employeesByDeviceId.set(deviceId, matches);
    }

    for (const log of logs) {
        const deviceId = normalizeDeviceId(log.deviceUserId ?? log.userId);
        const punch = localDateTime(log.recordTime ?? log.attTime);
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
