import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { User } from "../src/mongoose/schema/users.mjs";
import { hashPassword, validPassword } from "../src/util/helper.mjs";

const employee = {
    name: "Test Employee",
    username: "employee",
    email: "employee@example.com",
    department: "Factory",
    jobRole: "Factory-Staff",
    password: "SamplePassword1",
};

test("optional employee fields accept blanks and validate provided values", async () => {
    for (const age of [null, "", 16, 100]) {
        await new User({ ...employee, age, phoneNumber: "" }).validate();
    }
    await new User({ ...employee, phoneNumber: "0123456789" }).validate();
    for (const fields of [{ age: 15 }, { age: 101 }, { age: 17.5 }, { phoneNumber: "abcdefghij" },
        { phoneNumber: "12345" }, { deviceUserId: "x".repeat(33) }]) {
        await assert.rejects(new User({ ...employee, ...fields }).validate(), { name: "ValidationError" });
    }
});

test("account serialization omits internal fields even if explicitly loaded", () => {
    const user = new User({
        ...employee, resetTokenHash: "test", resetExpiresAt: new Date(),
        deactivatedAt: new Date(), deactivatedBy: new mongoose.Types.ObjectId(), adminChangeUntil: new Date(),
    });
    for (const key of ["password", "authVersion", "resetTokenHash", "resetExpiresAt",
        "deactivatedAt", "deactivatedBy", "adminChangeUntil"]) {
        assert.equal(Object.hasOwn(user.toJSON(), key), false);
    }
});

test("new passwords respect character and UTF-8 byte limits", () => {
    assert.equal(validPassword("a".repeat(11)), false);
    assert.equal(validPassword(" ".repeat(12)), false);
    assert.equal(validPassword("a".repeat(12)), true);
    assert.equal(validPassword("é".repeat(36)), true);
    assert.equal(validPassword("é".repeat(37)), false);
});

const testUri = process.env.MING_TEST_MONGO_URI;

test("account API with local MongoDB and mocked email", { skip: !testUri }, async (t) => {
    assert.match(testUri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/);
    process.env.SESSION_SECRET = randomUUID();
    process.env.RESEND_API_KEY = "test";
    process.env.RESEND_FROM = "test@example.com";
    process.env.NODE_ENV = "test";
    delete process.env.ZKTECO_DEVICE_IP;
    process.env.CLIENT_URL = "http://localhost:5173";
    const { createApp } = await import("../src/app.mjs");
    const dbName = "ming_test_" + randomUUID().replaceAll("-", "");
    await mongoose.connect(testUri, { dbName });
    const server = createApp().listen(0, "127.0.0.1");
    t.after(async () => {
        await new Promise((resolve) => server.close(resolve));
        assert.equal(mongoose.connection.name, dbName);
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port + "/api";
    const localFetch = globalThis.fetch;
    const messages = [];
    t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "https://api.resend.com/emails");
        messages.push(JSON.parse(options.body));
        return Response.json({ id: randomUUID() });
    });
    async function request(method, path, data, cookie, authorization) {
        const response = await localFetch(base + path, {
            method,
            headers: { "Content-Type": "application/json", ...(cookie && { cookie }), ...(authorization && { authorization }) },
            body: JSON.stringify(data),
        });
        return {
            status: response.status,
            body: await response.json(),
            cookie: response.headers.get("set-cookie")?.split(";")[0],
        };
    }
    const login = (username, password) => request("POST", "/login", { username, password });
    const forgot = (email) => request("POST", "/auth/forgot-password", { email });
    const reset = (token, newPassword) => request("POST", "/auth/reset-password", { token, newPassword });
    async function nextLink() {
        const count = messages.length;
        assert.equal((await forgot(" EMPLOYEE@EXAMPLE.COM ")).status, 202);
        for (let attempt = 0; attempt < 100 && messages.length === count; attempt++) await delay(20);
        const link = new URL(messages[count].text.split("\n")[1]);
        assert.equal(link.origin + link.pathname, "http://localhost:5173/reset-password");
        return new URLSearchParams(link.hash.slice(1)).get("token");
    }
    await User.init();
    const originalAdmin = await User.create({
        ...employee, email: "admin@example.com", username: "admin", department: "Admin",
        jobRole: "Admin", password: await hashPassword(employee.password),
    });
    // Existing installations have no deactivation field on older accounts.
    await User.collection.updateOne({ _id: originalAdmin._id }, { $unset: { deactivatedAt: 1 } });
    const admin = await login("admin", employee.password);
    assert.equal(admin.status, 200);
    assert.ok(admin.cookie);
    assert.equal(admin.body.sendUser.password, undefined);

    const registration = await request("POST", "/register", {
        ...employee, phoneNumber: "", address: "", age: "",
    }, admin.cookie);
    assert.equal(registration.status, 201);
    const id = registration.body._id;
    const path = "/users/" + id;
    const patch = (data, cookie = admin.cookie) =>
        request("PATCH", path, { data, upType: "updateDetails" }, cookie);
    const session = await login(employee.username, employee.password);
    assert.equal(session.status, 200);

    await t.test("active sessions extend their stored expiry with each request", async () => {
        const sessions = mongoose.connection.collection("sessions");
        const stored = await sessions.findOne({ session: { $regex: id } });
        assert.ok(stored);
        await sessions.updateOne({ _id: stored._id }, {
            $set: { expires: new Date(Date.now() + 60_000) },
        });
        const me = await request("GET", "/me", undefined, session.cookie);
        assert.equal(me.status, 200);
        assert.equal(me.cookie, session.cookie);
        const refreshed = await sessions.findOne({ _id: stored._id });
        assert.ok(refreshed.expires.getTime() > Date.now() + 23 * 60 * 60 * 1000);
    });

    await t.test("updates validate fields and preserve the username", async () => {
        for (const data of [{ age: 13 }, { age: 16.2 }, { phoneNumber: "abcdef1234" },
            { username: " " }, { department: "Admin" }]) {
            assert.equal((await patch(data)).status, 400);
        }
        assert.equal((await patch({ jobRole: "Admin" }, session.cookie)).status, 403);
        const updated = await patch({ phoneNumber: "0123456789", age: 16 });
        assert.equal(updated.status, 200);
        assert.equal(updated.body.username, employee.username);
        assert.equal(updated.body.password, undefined);
    });

    await t.test("unverified and unknown emails get the same error without a reset link", async () => {
        const unverified = await forgot(" EMPLOYEE@EXAMPLE.COM ");
        assert.equal(unverified.status, 400);
        assert.equal(unverified.body.code, "EMAIL_NOT_VERIFIED");
        assert.match(unverified.body.message, /isn't verified for password recovery/);
        const unknown = await forgot("unknown@example.com");
        assert.equal(unknown.status, unverified.status);
        assert.deepEqual(unknown.body, unverified.body);
        const record = await User.findById(id).select("+resetTokenHash +resetExpiresAt");
        assert.equal(record.resetTokenHash, undefined);
        assert.equal(record.resetExpiresAt, undefined);
        assert.equal(messages.length, 0);
    });

    await t.test("email verification and signed-in password changes use separate codes", async () => {
        const sendOtp = async (type, data) => {
            const endpoint = "/users/me/" + type + "-otp";
            const result = await request("POST", endpoint, { currentPassword: employee.password, ...data }, session.cookie);
            assert.equal(result.status, 200);
            const otp = messages.at(-1).text.match(/\d{6}/)[0];
            const verified = await request("POST", endpoint + "/verify", { otp }, session.cookie);
            assert.equal(verified.status, 200);
        };
        await sendOtp("email", { email: employee.email });
        const change = { upType: "updatePassword", data: {
            currentPassword: employee.password, newPassword: "UpdatedPassword1",
        } };
        assert.equal((await request("PATCH", path, change, session.cookie)).status, 403);
        await sendOtp("password");
        assert.equal((await request("PATCH", path, change, session.cookie)).status, 200);
        assert.equal((await request("GET", "/me", undefined, session.cookie)).status, 200);
        assert.equal((await login(employee.email, change.data.newPassword)).status, 200);
    });

    await t.test("reset links expire, can only be used once and invalidate existing sessions", async () => {
        const expired = await nextLink();
        assert.equal((await forgot(employee.email)).status, 202);
        const record = await User.findById(id).select("+resetTokenHash");
        assert.ok(record.resetTokenHash && record.resetTokenHash !== expired);
        await User.updateOne({ _id: id }, { resetExpiresAt: new Date(0) });
        assert.equal((await reset(expired, "NewPassword1")).status, 400);
        const token = await nextLink();
        assert.equal((await reset(token, "short")).status, 400);
        const results = await Promise.all([reset(token, "NewPassword1"), reset(token, "NewPassword1")]);
        assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
        const stale = await request("GET", "/me", undefined, session.cookie);
        assert.equal(stale.status, 401);
        assert.equal(stale.body.code, "SESSION_EXPIRED");
        assert.equal((await login(employee.email, "NewPassword1")).status, 200);
    });

    await t.test("Android sync needs a date-specific admin code and preserves saved punches offline", async () => {
        const date = "2026-12-09";
        await User.updateOne({ _id: id }, { deviceUserId: "0017" });
        const clockPage = "/attendance?date=" + date;
        const createCode = (cookie) => request("POST", "/attendance/android-code", { date }, cookie);
        const upload = (code, punches, day = date) => request("POST", "/attendance/android-sync",
            { date: day, punches }, undefined, "Bearer " + code);
        const staff = await login(employee.email, "NewPassword1");
        assert.equal((await createCode(staff.cookie)).status, 403);
        assert.equal((await request("GET", clockPage, undefined, admin.cookie)).status, 503);
        const { code } = (await createCode(admin.cookie)).body;
        assert.match(code, /^20261209-[A-F0-9]{16}$/);
        const log = [["0017", "08:30:00"], ["0017", "08:30:00"], ["32", "11:00:01"]];
        assert.equal((await upload(code, log, "2026-12-08")).status, 401);
        assert.equal((await upload(code, [["0017", "26:34:55"]])).status, 400);
        assert.equal((await upload(code, log)).status, 200);
        assert.equal((await upload(code, log)).status, 401);
        const next = (await createCode(admin.cookie)).body.code;
        assert.equal((await upload(next, [["0017", "12:05:10"]])).status, 200);
        const result = await request("GET", clockPage, undefined, admin.cookie);
        assert.equal(result.status, 200);
        assert.equal(result.body.source, "android");
        assert.equal(result.body.totals.present, 2);
        assert.equal(result.body.totals.unmatched, 1);
        assert.equal(result.body.rows[0].employeeName, employee.name);
        assert.equal(result.body.rows[0].status, "On break");
        assert.deepEqual(result.body.rows[0].punches, [date + "T08:30:00", date + "T12:05:10"]);
        assert.equal((await request("GET", clockPage, undefined, staff.cookie)).status, 403);
    });

    const adminId = admin.body.sendUser._id;
    const deactivate = (target, cookie = admin.cookie) =>
        request("DELETE", "/users/" + target, undefined, cookie);
    const changeRole = (target, role, cookie = admin.cookie) =>
        request("PATCH", "/users/" + target, { upType: "updateDetails", data: role }, cookie);
    const staffRole = { department: "Factory", jobRole: "Factory-Staff" };
    const adminRole = { department: "Admin", jobRole: "Admin" };
    async function addAdmin(username) {
        const created = await request("POST", "/register", {
            ...employee, ...adminRole, username, email: username + "@example.com",
        }, admin.cookie);
        assert.equal(created.status, 201);
        const account = await login(username, employee.password);
        assert.equal(account.status, 200);
        return { id: created.body._id, cookie: account.cookie };
    }

    await t.test("admins cannot deactivate themselves or demote the last active admin", async () => {
        for (const target of [adminId, adminId.toUpperCase()]) {
            const result = await deactivate(target);
            assert.equal(result.status, 403);
            assert.match(result.body.message, /your own account/);
            const demotion = await changeRole(target, staffRole);
            assert.equal(demotion.status, 403);
            assert.match(demotion.body.message, /active admin/);
        }
        const record = await User.findById(adminId).select("+adminChangeUntil");
        assert.equal(record.jobRole, "Admin");
        assert.equal(record.adminChangeUntil, undefined);
        assert.equal((await request("GET", "/me", undefined, admin.cookie)).status, 200);
    });

    await t.test("deactivation revokes all devices and reset links while keeping the employee record", async () => {
        const current = await login(employee.email, "NewPassword1");
        const second = await login(employee.email, "NewPassword1");
        assert.notEqual(current.cookie, second.cookie);
        const token = await nextLink();
        const before = await User.findById(id).select("+authVersion");
        const sessions = mongoose.connection.collection("sessions");
        const stored = await sessions.find({ session: { $regex: id } }).toArray();
        assert.ok(stored.length >= 2);
        assert.equal((await deactivate(adminId, current.cookie)).status, 403);
        assert.equal((await deactivate("bad-id")).status, 400);
        const failure = t.mock.method(User, "findOneAndUpdate", () => { throw new Error("Database unavailable"); });
        const failed = await deactivate(id);
        failure.mock.restore();
        assert.equal(failed.status, 500);
        assert.doesNotMatch(JSON.stringify(failed.body), /Database unavailable/);

        const result = await deactivate(id);
        assert.equal(result.status, 200);
        assert.deepEqual(result.body, { message: "Employee deactivated.", id });
        const record = await User.findById(id).select("+deactivatedAt +deactivatedBy +authVersion +resetTokenHash +resetExpiresAt");
        assert.ok(record.deactivatedAt instanceof Date);
        assert.equal(record.deactivatedBy.toString(), adminId);
        assert.equal(record.authVersion, before.authVersion + 1);
        assert.equal(record.resetTokenHash, undefined);
        assert.equal(record.resetExpiresAt, undefined);
        assert.equal(record.deviceUserId, "0017");
        assert.equal(await sessions.countDocuments({ session: { $regex: id } }), 0);
        // Even an in-flight request that writes a stale session back cannot regain access.
        await sessions.insertMany(stored);
        for (const device of [current, second]) {
            const result = await request("GET", "/me", undefined, device.cookie);
            assert.equal(result.status, 401);
            assert.equal(result.body.code, "SESSION_EXPIRED");
        }
        assert.equal((await login(employee.email, "NewPassword1")).status, 401);
        assert.equal((await forgot(employee.email)).status, 400);
        assert.equal((await reset(token, "AnotherPassword1")).status, 400);
        assert.equal((await deactivate(id)).status, 404);
        assert.equal((await request("GET", path, undefined, admin.cookie)).status, 404);
        assert.equal((await patch({ name: "Changed" })).status, 404);
        const directory = await request("GET", "/users", undefined, admin.cookie);
        assert.deepEqual(directory.body.map((user) => user._id), [adminId]);
        assert.equal((await request("POST", "/register", employee, admin.cookie)).status, 409);
    });

    await t.test("deactivation during password verification prevents a new session", async (t) => {
        const username = "concurrent-login";
        const created = await request("POST", "/register", {
            ...employee, username, email: "concurrent@example.com",
        }, admin.cookie);
        assert.equal(created.status, 201);
        const compare = bcrypt.compare;
        t.mock.method(bcrypt, "compare", async (...args) => {
            const valid = await compare(...args);
            assert.equal((await deactivate(created.body._id)).status, 200);
            return valid;
        });
        const result = await login(username, employee.password);
        assert.equal(result.status, 401);
        assert.equal(result.body.sendUser, undefined);
        const sessions = mongoose.connection.collection("sessions");
        assert.equal(await sessions.countDocuments({ session: { $regex: created.body._id } }), 0);
    });

    await t.test("resync keeps past attendance and omits inactive staff from later rosters", async () => {
        await User.updateOne({ _id: id }, { deactivatedAt: new Date("2026-12-10T03:00:00Z") });
        for (const date of ["2026-12-09", "2026-12-11"]) {
            const grant = await request("POST", "/attendance/android-code", { date }, admin.cookie);
            const upload = await request("POST", "/attendance/android-sync", {
                date, punches: [["32", "12:20:00"]],
            }, undefined, "Bearer " + grant.body.code);
            assert.equal(upload.status, 200);
            const result = await request("GET", "/attendance?date=" + date, undefined, admin.cookie);
            const row = result.body.rows.find((row) => row.deviceUserId === "0017");
            if (date === "2026-12-09") {
                assert.equal(row.employeeName, employee.name);
                assert.equal(row.department, employee.department);
                assert.deepEqual(row.punches, [date + "T08:30:00", date + "T12:05:10"]);
            } else {
                assert.equal(row, undefined);
            }
        }
    });

    await t.test("a second admin can step down or be deactivated and cannot reuse an Android code", async () => {
        const other = await addAdmin("second-admin");
        assert.equal((await deactivate(adminId)).status, 403);
        assert.equal((await changeRole(other.id, staffRole, other.cookie)).status, 200);
        assert.equal((await deactivate(adminId, other.cookie)).status, 403);
        assert.equal((await changeRole(other.id, adminRole)).status, 200);
        const date = "2026-12-09";
        const grant = await request("POST", "/attendance/android-code", { date }, other.cookie);
        assert.equal(grant.status, 201);
        assert.equal((await deactivate(other.id)).status, 200);
        const upload = await request("POST", "/attendance/android-sync", {
            date, punches: [["32", "13:15:00"]],
        }, undefined, "Bearer " + grant.body.code);
        assert.equal(upload.status, 403);
        assert.equal((await request("GET", "/me", undefined, other.cookie)).status, 401);
        assert.equal((await changeRole(adminId, staffRole)).status, 403);
    });

    await t.test("simultaneous changes cannot remove both remaining admins", async () => {
        const other = await addAdmin("third-admin");
        const results = await Promise.all([
            changeRole(adminId, staffRole),
            changeRole(other.id, staffRole, other.cookie),
        ]);
        assert.ok(results.every(({ status }) => [200, 403, 409].includes(status)));
        assert.ok(results.some(({ status }) => status !== 200));
        assert.ok(await User.exists({ deactivatedAt: null, jobRole: "Admin" }));
        assert.equal(await User.countDocuments({ adminChangeUntil: { $ne: null } }), 0);
    });

    await t.test("logout still ends the requesting session", async () => {
        assert.equal((await request("POST", "/logout", {}, admin.cookie)).status, 200);
        assert.equal((await request("GET", "/me", undefined, admin.cookie)).status, 401);
    });
});
