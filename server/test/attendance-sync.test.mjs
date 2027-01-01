import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { fakeClock } from "./fixtures/k1000.mjs";
import { poll, readerSettings } from "../clock/reader.mjs";
import { Attendance, ClockSync } from "../src/mongoose/schema/attendance.mjs";
import { User } from "../src/mongoose/schema/users.mjs";
import { hashPassword } from "../src/util/helper.mjs";

const uri = process.env.MING_TEST_MONGO_URI;

test("office reader refuses a remote HTTP server", () => {
    assert.throws(() => readerSettings({
        SERVER_API: "http://example.com/api", ATTENDANCE_READER_TOKEN: randomUUID(),
    }), /HTTPS/);
});

test("web attendance imports all days, merges retries and keeps history when offline", { skip: !uri }, async t => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/);
    process.env.NODE_ENV = "test";
    process.env.ATTENDANCE_READER_TOKEN = randomUUID();
    process.env.SESSION_SECRET = randomUUID();
    process.env.ATTENDANCE_TIME_ZONE = "Asia/Colombo";
    const { createApp } = await import("../src/app.mjs");
    const dbName = "attendance_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(uri, { dbName });
    const clock = await fakeClock();
    const server = createApp().listen(0, "127.0.0.1");
    t.after(async () => {
        await clock.close();
        await new Promise(resolve => server.close(resolve));
        assert.equal(mongoose.connection.name, dbName);
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    await once(server, "listening");
    await Attendance.init();
    const url = "http://127.0.0.1:" + server.address().port + "/api";
    const settings = readerSettings({
        ZKTECO_DEVICE_IP: clock.settings.host, ZKTECO_DEVICE_PORT: String(clock.settings.port),
        ZKTECO_COMM_KEY: clock.settings.key, SERVER_API: url,
        ATTENDANCE_READER_TOKEN: process.env.ATTENDANCE_READER_TOKEN,
    });
    const request = async (path, auth, body, status = 200) => {
        const response = await fetch(url + path, {
            method: body ? "POST" : "GET",
            headers: { ...auth, "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        assert.equal(response.status, status, path + " returned " + response.status);
        return response;
    };
    const login = async (name, jobRole) => {
        const password = randomUUID();
        await User.create({
            name, username: name, password: await hashPassword(password), jobRole,
            department: jobRole === "Admin" ? "Admin" : "Factory",
            deviceUserId: jobRole === "Admin" ? undefined : "0017",
        });
        const response = await request("/login", {}, { username: name, password });
        return { Cookie: response.headers.get("set-cookie").split(";")[0] };
    };
    const admin = await login("admin", "Admin");
    const staff = await login("employee", "Factory-Staff");
    const machine = { Authorization: "Bearer " + settings.token };
    const trigger = () => request("/attendance/sync", admin, {}, 202);
    const status = async () => (await request("/attendance/sync", admin)).json();
    const day = async date => (await request("/attendance?date=" + date, admin)).json();
    await request("/attendance", staff, undefined, 403);
    await request("/attendance/sync", staff, {}, 403);
    await request("/attendance/sync", machine, {}, 401);
    await request("/attendance/reader/poll", admin, {}, 401);
    assert.equal(await poll(settings), "idle");
    await Promise.all([trigger(), trigger()]);
    assert.equal((await status()).state, "waiting");
    clock.logs.push(clock.logs[0], ["0030", "2026-12-09T09:00:12"]);
    clock.chunked = true;
    assert.equal(await poll(settings), "complete");
    assert.equal((await status()).punchCount, 3);
    assert.equal(await poll(settings), "idle");
    assert.equal(clock.connections, 1);
    const today = await day("2026-12-09");
    assert.deepEqual(today.availableDates, ["2026-12-09", "2026-12-08"]);
    assert.equal(today.totals.present, 2);
    const row = today.rows.find(r => r.deviceUserId === "0017");
    assert.equal(row.deviceName, "Clock worker");
    assert.equal(today.rows.find(r => r.deviceUserId === "0030").deviceName, "");
    assert.equal(today.rows.find(r => r.deviceUserId === "42").deviceName, "Second worker");
    assert.ok(!("unmatched" in today.totals));
    const stored = await Attendance.findOne({ deviceUserId: "0017" }).lean();
    assert.equal(stored.deviceName, "Clock worker");
    for (const field of ["employeeName", "department", "mappingStatus"]) {
        assert.ok(!(field in row));
        assert.ok(!(field in stored));
    }
    assert.deepEqual(row.punches, ["2026-12-09T08:30:00"]);
    assert.ok(!JSON.stringify(today).includes("private"));
    assert.equal((await day("2026-12-08")).totals.present, 1);
    assert.equal(clock.connections, 1);

    clock.logs = [["0017", "2026-12-09T12:00:01"]];
    clock.users[0][1] = "New clock name";
    await trigger();
    assert.equal(await poll(settings), "complete");
    const history = (await day("2026-12-09")).rows.find(r => r.deviceUserId === "0017");
    assert.equal(history.deviceName, "New clock name");
    assert.deepEqual(history.punches, ["2026-12-09T08:30:00", "2026-12-09T12:00:01"]);
    assert.equal((await day("2026-12-08")).totals.present, 1);
    assert.equal(await Attendance.countDocuments(), 3);

    await User.updateOne({ username: "employee" }, { deactivatedAt: new Date("2026-12-10T03:00:00Z") });
    assert.equal((await day("2026-12-09")).rows.find(r => r.deviceUserId === "0017").deviceName, "New clock name");
    const noScans = (await day("2026-12-11")).rows.find(r => r.deviceUserId === "0017");
    assert.equal(noScans.deviceName, "New clock name");
    assert.equal(noScans.status, "No attendance");

    // The old directory mapping must never surface when the clock only returns punches.
    await User.updateOne({ username: "admin" }, { deviceUserId: "9000" });
    await ClockSync.updateOne({}, { $unset: { roster: 1 } });
    await Attendance.collection.updateOne({ deviceUserId: "0017" }, {
        $set: { employeeName: "Old directory name", department: "Factory", mappingStatus: "matched" },
    });
    clock.hideRoster = true;
    await trigger();
    assert.equal(await poll(settings), "complete");
    const savedDay = await day("2026-12-09");
    assert.equal(savedDay.rows.find(r => r.deviceUserId === "0017").deviceName, "New clock name");
    assert.ok(!savedDay.rows.some(r => r.deviceUserId === "9000"));
    assert.ok(!JSON.stringify(savedDay).includes("Old directory name"));
    await trigger();
    assert.equal(await poll({ ...settings, clock: { ...settings.clock, key: "" } }), "key");
    assert.equal((await status()).state, "failed");
    assert.equal((await day("2026-12-09")).totals.present, 2);
    await trigger();
    const job = await (await request("/attendance/reader/poll", machine, {})).json();
    const target = "/attendance/reader/" + job.request + "/result";
    await request(target, machine, { logs: [["1", "2026-02-30T08:30:00"]], deviceUsers: [] }, 400);
    assert.equal((await status()).state, "failed");
    await trigger();
    const retry = await (await request("/attendance/reader/poll", machine, {})).json();
    await request(target, machine, { logs: [], deviceUsers: [] }, 409);
    await ClockSync.updateOne({}, { deadline: new Date(0) });
    await request("/attendance/reader/" + retry.request + "/result", machine, { logs: [], deviceUsers: [] }, 409);
    assert.equal((await status()).state, "failed");
    assert.equal(await Attendance.countDocuments(), 3);

    await Attendance.create({
        date: "2026-10-01",
        timeZone: "Asia/Colombo",
        deviceUserId: "99",
        deviceName: "Inactive worker",
        status: "Working",
        punches: ["2026-10-01T08:30:00"],
    });
    await ClockSync.updateOne({}, { $push: { roster: { userId: "99", name: "Inactive worker" } } });
    assert.ok(!(await day("2026-12-09")).rows.some(row => row.deviceUserId === "99"));
});
