// Use the warehouse calendar regardless of the server's local time zone.
const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit",
});

export function movementDay(timestamp = new Date()) {
    return calendar.format(timestamp);
}

export function isValidCalendarDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseMovementDate(value, today = movementDay()) {
    if (value == null || value === "") return { date: today };
    if (!isValidCalendarDate(value)) {
        return { error: "Choose a valid movement date or leave it blank for today." };
    }
    if (value > today) {
        return { error: "Movement date cannot be in the future. Choose today or an earlier date." };
    }
    return { date: value };
}
