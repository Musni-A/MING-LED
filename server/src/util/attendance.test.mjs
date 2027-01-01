import test from "node:test";
import assert from "node:assert/strict";

import {
    buildAttendanceRows,
    getDateInTimeZone,
    getDateOneMonthAgoInTimeZone,
    isValidAttendanceDate,
} from "./attendance.mjs";

test("buildAttendanceRows sorts four daily punches and keeps the clock's user name", () => {
    const rows = buildAttendanceRows({
        date: "2026-12-09",
        deviceUsers: [{ userId: "17", name: "Device Name" }],
        logs: [
            { deviceUserId: "17", recordTime: new Date(2026, 11, 9, 12, 15) },
            { deviceUserId: "17", recordTime: new Date(2026, 11, 9, 3, 30) },
            { deviceUserId: "17", recordTime: new Date(2026, 11, 9, 4, 0) },
            { deviceUserId: "17", recordTime: new Date(2026, 11, 9, 12, 0) },
            { deviceUserId: "17", recordTime: new Date(2026, 11, 10, 3, 0) },
        ],
    });

    assert.deepEqual(rows[0], {
        deviceUserId: "17",
        deviceName: "Device Name",
        status: "Checked out",
        checkIn: "03:30",
        breakOut: "04:00",
        breakIn: "12:00",
        checkOut: "12:15",
        extraPunches: 0,
        extraPunchTimes: [],
        punches: [
            "2026-12-09T03:30:00",
            "2026-12-09T04:00:00",
            "2026-12-09T12:00:00",
            "2026-12-09T12:15:00",
        ],
    });
});

test("buildAttendanceRows keeps unnamed clock users and labels missing and extra punches", () => {
    const rows = buildAttendanceRows({
        date: "2026-12-09",
        deviceUsers: [
            { userId: "0021", name: "  " },
            { userId: "22", name: "No scans" },
        ],
        logs: [
            { deviceUserId: "0021", recordTime: new Date("2026-12-09T03:00:00Z") },
            { deviceUserId: "0021", recordTime: new Date("2026-12-09T04:00:00Z") },
            { deviceUserId: "0021", recordTime: new Date("2026-12-09T05:00:00Z") },
            { deviceUserId: "0021", recordTime: new Date("2026-12-09T06:00:00Z") },
            { deviceUserId: "0021", recordTime: new Date("2026-12-09T07:00:00Z") },
        ],
    });

    assert.equal(rows[0].deviceUserId, "0021");
    assert.equal(rows[0].deviceName, "");
    assert.equal(rows[0].extraPunches, 1);
    assert.equal(rows[0].status, "Checked out");
    assert.equal(rows[1].status, "No attendance");
});

test("buildAttendanceRows maps the intermediate punch counts to attendance status", () => {
    const logs = [1, 2, 3, 4].map((punchCount) => ({
        deviceUserId: "31",
        recordTime: new Date(2026, 11, 9, punchCount),
    }));

    for (const [punchCount, expected] of [
        [1, "Working"],
        [2, "On break"],
        [3, "Working"],
        [4, "Checked out"],
    ]) {
        const row = buildAttendanceRows({
            date: "2026-12-09",
            deviceUsers: [{ userId: "31", name: "Test" }],
            logs: logs.slice(0, punchCount),
        })[0];
        assert.equal(row.status, expected);
    }
});

test("buildAttendanceRows groups ZKTeco wall-clock punches without applying the server offset", () => {
    const rows = buildAttendanceRows({
        date: "2026-12-09",
        timeZone: "Asia/Kolkata",
        deviceUsers: [
            { userId: "41", name: "Device wall clock" },
            { userId: "42", name: "Timestamp" },
        ],
        logs: [
            {
                deviceUserId: "41",
                recordTime: "Wed Dec 09 2026 00:30:00 GMT+0000 (Coordinated Universal Time)",
            },
            {
                deviceUserId: "42",
                recordTime: new Date("2026-12-08T19:00:00Z"),
            },
        ],
    });

    assert.equal(rows[0].status, "Working");
    assert.equal(rows[0].checkIn, "00:30");
    assert.deepEqual(rows[0].punches, ["2026-12-09T00:30:00"]);
    assert.equal(rows[1].checkIn, "00:30");
});

test("attendance date helpers validate calendar dates and use the configured zone", () => {
    assert.equal(isValidAttendanceDate("2026-12-09"), true);
    assert.equal(isValidAttendanceDate("2026-02-30"), false);
    assert.equal(isValidAttendanceDate("09-12-2026"), false);
    assert.equal(
        getDateInTimeZone(new Date("2026-12-08T19:00:00Z"), "Asia/Kolkata"),
        "2026-12-09"
    );
    assert.equal(
        getDateOneMonthAgoInTimeZone(new Date("2026-03-31T12:00:00Z"), "Asia/Kolkata"),
        "2026-02-28"
    );
    assert.equal(
        getDateOneMonthAgoInTimeZone(new Date("2024-03-31T12:00:00Z"), "Asia/Kolkata"),
        "2024-02-29"
    );
});
