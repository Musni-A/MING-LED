import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import mongoose from "mongoose";
import { User } from "../src/mongoose/schema/users.mjs";
import { LightType } from "../src/mongoose/schema/lightType.mjs";
import { LightWatts } from "../src/mongoose/schema/lightWatts.mjs";
import { PartsHistory } from "../src/mongoose/schema/partsHistory.mjs";
import { hashPassword } from "../src/util/helper.mjs";
import { movementDay } from "../src/util/movementDate.mjs";

test("LightType schema requires partsName", async () => {
    await assert.rejects(
        new LightType({ typeName: "Bulb", parts: [{ partsName: "" }] }).validate(),
        { name: "ValidationError" }
    );
});

const testUri = process.env.MING_TEST_MONGO_URI;

test("parts routes, RBAC, OTP concurrency, and reset session revocation", { skip: !testUri }, async (t) => {
    assert.match(testUri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/);
    process.env.SESSION_SECRET = randomUUID();
    process.env.RESEND_API_KEY = "test";
    process.env.RESEND_FROM = "test@example.com";
    process.env.NODE_ENV = "test";
    process.env.CLIENT_URL = "http://localhost:5173";

    const { createApp } = await import("../src/app.mjs");
    const dbName = "ming_parts_sec_" + randomUUID().replaceAll("-", "");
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
    const messages = [];
    const localFetch = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "https://api.resend.com/emails");
        messages.push(JSON.parse(options.body));
        return Response.json({ id: randomUUID() });
    });

    async function api(method, path, data, cookie) {
        const res = await localFetch(base + path, {
            method,
            headers: {
                "Content-Type": "application/json",
                ...(cookie && { cookie }),
            },
            ...(data !== undefined && { body: JSON.stringify(data) }),
        });
        return {
            status: res.status,
            body: await res.json(),
            cookie: res.headers.get("set-cookie")?.split(";")[0],
        };
    }

    const password = "SamplePassword123";
    const hash = await hashPassword(password);
    async function makeUser(username, jobRole, extra = {}) {
        const user = await User.create({
            name: username,
            username,
            password: hash,
            department: jobRole === "Admin" ? "Admin" : jobRole === "Factory-Staff" ? "Factory" : "Store-keeper",
            jobRole,
            ...extra,
        });
        const login = await api("POST", "/login", { username, password });
        assert.equal(login.status, 200);
        return { id: user.id, cookie: login.cookie };
    }

    const admin = await makeUser("admin-user", "Admin", {
        email: "admin-user@example.com",
        emailVerifiedAt: new Date(),
    });
    const partsKeeper = await makeUser("parts-keeper", "Component-parts-SK");
    const factory = await makeUser("factory-user", "Factory-Staff");

    await t.test("restricts sensitive read routes and Admin-only catalog mutations", async () => {
        for (const path of ["/users", "/lightType", "/lightWatts", "/getFinishingGoodsHistory", "/parts-history/dates"]) {
            assert.equal((await api("GET", path, undefined, factory.cookie)).status, 403);
        }
        assert.equal((await api("GET", "/users", undefined, partsKeeper.cookie)).status, 403);
        assert.equal((await api("GET", "/users/" + admin.id, undefined, partsKeeper.cookie)).status, 403);
        assert.equal((await api("GET", "/users/" + partsKeeper.id, undefined, partsKeeper.cookie)).status, 200);

        assert.equal(
            (await api("POST", "/lightType", { typeName: "Panel", parts: [{ partsName: "Driver" }] }, partsKeeper.cookie)).status,
            403
        );
        assert.equal(
            (await api("POST", "/lightWatts", { typeName: "Panel", watts: "12W", parts: [{ partsName: "Driver", quantity: 5 }] }, partsKeeper.cookie)).status,
            403
        );
    });

    await t.test("parts-history/dates is reachable and validates :date", async () => {
        const emptyDates = await api("GET", "/parts-history/dates", undefined, partsKeeper.cookie);
        assert.equal(emptyDates.status, 200);
        assert.deepEqual(emptyDates.body, { success: true, dates: [] });

        const badDate = await api("GET", "/parts-history/not-a-date", undefined, partsKeeper.cookie);
        assert.equal(badDate.status, 400);
    });

    await t.test("PATCH /lightWatts handles invalid/insufficient quantities cleanly and guards concurrency", async () => {
        const createdType = await api("POST", "/lightType", {
            typeName: "Bulb",
            parts: [{ partsName: "Driver" }, { partsName: "Body" }],
        }, admin.cookie);
        assert.equal(createdType.status, 200);

        const createdVariant = await api("POST", "/lightWatts", {
            typeName: "Bulb",
            watts: "9W",
            parts: [{ partsName: "Driver", quantity: 10 }, { partsName: "Body", quantity: 10 }],
        }, admin.cookie);
        assert.equal(createdVariant.status, 201);
        const variantId = createdVariant.body.data.lightWatts.id;
        const tomorrow = movementDay(new Date(Date.now() + 86400000));

        for (const badPayload of [
            { id: variantId, arithType: "add", parts: { Driver: -5 } },
            { id: variantId, arithType: "add", parts: { Driver: "abc" } },
            { id: variantId, arithType: "subtract", parts: { Driver: 25 } },
            { id: variantId, arithType: "add", parts: {} },
            { id: variantId, arithType: "add", parts: { Driver: 5 }, date: tomorrow },
            { id: variantId, arithType: "subtract", parts: { Driver: 2 }, date: "2025-02-29" },
        ]) {
            const res = await api("PATCH", "/lightWatts", badPayload, partsKeeper.cookie);
            assert.equal(res.status, 400);
            assert.equal(res.body.success, false);
        }

        const unchanged = await LightWatts.findById(variantId).lean();
        assert.equal(unchanged.parts[0].quantity, 10);

        // Concurrent subtracts of 7 from 10 must only allow one to succeed.
        const [first, second] = await Promise.all([
            api("PATCH", "/lightWatts", { id: variantId, arithType: "subtract", parts: { Driver: 7 } }, partsKeeper.cookie),
            api("PATCH", "/lightWatts", { id: variantId, arithType: "subtract", parts: { Driver: 7 } }, partsKeeper.cookie),
        ]);
        assert.deepEqual([first.status, second.status].sort(), [200, 409]);

        const afterConcurrent = await LightWatts.findById(variantId).lean();
        assert.equal(afterConcurrent.parts[0].quantity, 3);

        const okUpdate = first.status === 200 ? first.body : second.body;
        assert.equal(okUpdate.date, movementDay());
        const future = await api("POST", "/createPartsHistory", { ...okUpdate, date: tomorrow }, partsKeeper.cookie);
        assert.equal(future.status, 400);
        assert.match(future.body.message, /future/);
        // PATCH now records the movement. The old confirmation must never create a second copy.
        assert.equal(await PartsHistory.countDocuments({ date: tomorrow }), 0);
        assert.equal(await PartsHistory.countDocuments({ date: okUpdate.date }), 1);
        const historyRes = await api("POST", "/createPartsHistory", okUpdate, partsKeeper.cookie);
        assert.equal(historyRes.status, 200);
        assert.equal(await PartsHistory.countDocuments(), 1);

        const datesRes = await api("GET", "/parts-history/dates", undefined, partsKeeper.cookie);
        assert.equal(datesRes.status, 200);
        assert.equal(datesRes.body.dates.length, 1);
        assert.equal(datesRes.body.dates[0].slice(0, 10), movementDay());

        const date = "2024-02-29";
        for (const quantity of [2, 3]) {
            const movement = await api("PATCH", "/lightWatts", {
                id: variantId, arithType: "add", parts: { Driver: quantity }, date,
            }, partsKeeper.cookie);
            assert.equal(movement.status, 200);
            assert.equal(movement.body.date, date);
            assert.equal((await api("POST", "/createPartsHistory", movement.body, partsKeeper.cookie)).status, 200);
        }
        const backdated = await api("GET", "/parts-history/" + date, undefined, partsKeeper.cookie);
        assert.equal(backdated.body.data.partsOfWatts[0].parts[0].quantity, 5);
        assert.equal(await PartsHistory.countDocuments(), 2);

        // productPriceUpdate validation and response shape
        assert.equal((await api("PATCH", "/productPriceUpdate", { productId: "bad", price: 10 }, admin.cookie)).status, 400);
        assert.equal((await api("PATCH", "/productPriceUpdate", { productId: variantId, price: -1 }, admin.cookie)).status, 400);
        const priceOk = await api("PATCH", "/productPriceUpdate", { productId: variantId, price: 350 }, admin.cookie);
        assert.equal(priceOk.status, 200);
        assert.equal(priceOk.body.success, true);
        assert.deepEqual(priceOk.body.updated, [{ _id: variantId, quantity: 0, price: 350 }]);
    });

    const readDay = async (date) => (await api("GET", "/parts-history/" + date, undefined, admin.cookie)).body.data;
    const deleted = (cookie = admin.cookie) => api("GET", "/parts-history/deleted", undefined, cookie);
    const remove = (row, cookie = admin.cookie) =>
        api("DELETE", "/parts-history/" + row._id, { revision: row.revision }, cookie);
    const restore = (id, cookie = admin.cookie) =>
        api("POST", "/parts-history/" + id + "/restore", undefined, cookie);
    const createVariant = (watts) => LightWatts.create({
        typeName: "Lamp", watts, quantity: 30, price: 400,
        parts: [{ partsName: "Cap", quantity: 10 }, { partsName: "Driver", quantity: 6 }],
    });
    const move = (variant, date, arithType, parts) => api("PATCH", "/lightWatts", {
        id: variant.id, date, arithType, parts,
    }, partsKeeper.cookie);
    const stock = async (variant) => (await LightWatts.findById(variant.id)).parts.map((part) => part.quantity);

    await t.test("only admins can reverse a whole card and undo it without losing later changes", async () => {
        const date = "2024-04-01";
        const lamp = await createVariant("10W");
        assert.equal((await move(lamp, date, "add", { Cap: 2, Driver: 3 })).status, 200);
        const [stale] = (await readDay(date)).partsOfWatts;
        assert.equal((await move(lamp, date, "add", { Cap: 4 })).status, 200);
        assert.equal((await remove(stale)).status, 409);
        assert.equal((await move(lamp, date, "subtract", { Cap: 1 })).status, 200);
        const row = (await readDay(date)).partsOfWatts.find((entry) => entry.arithType === "add");
        assert.equal((await remove(row, "")).status, 401);
        assert.equal((await remove(row, partsKeeper.cookie)).status, 403);
        assert.equal((await deleted(partsKeeper.cookie)).status, 403);
        assert.deepEqual(await stock(lamp), [15, 9]);
        const removal = await remove(row);
        assert.equal(removal.status, 200);
        assert.equal((await remove(row)).status, 404);
        assert.deepEqual(await stock(lamp), [9, 6]);
        const active = await readDay(date);
        assert.equal(active.deletedMovements, undefined);
        assert.deepEqual(active.partsOfWatts.map((r) => r.arithType), ["subtract"]);
        const trash = await deleted();
        assert.equal(trash.status, 200);
        const [entry] = trash.body.data.partsOfWatts;
        assert.equal(entry._id, removal.body.deletionId);
        assert.equal(entry.date.slice(0, 10), date);
        assert.deepEqual(entry.parts.map((part) => part.quantity), [6, 3]);
        assert.equal((await restore(entry._id, partsKeeper.cookie)).status, 403);
        assert.equal((await move(lamp, date, "add", { Driver: 1 })).status, 200);
        assert.equal((await restore(entry._id)).status, 200);
        assert.equal((await restore(entry._id)).status, 404);
        assert.deepEqual(await stock(lamp), [15, 10]);
        const merged = (await readDay(date)).partsOfWatts;
        assert.equal(merged.length, 2);
        const restored = merged.find((r) => r.arithType === "add");
        assert.deepEqual(Object.fromEntries(restored.parts.map((p) => [p.partsName, p.quantity])), { Cap: 6, Driver: 4 });
        assert.deepEqual((await deleted()).body.data.partsOfWatts, []);
        const product = await LightWatts.findById(lamp.id);
        assert.equal(product.price, 400);
        assert.equal(product.quantity, 30);
    });

    await t.test("insufficient stock blocks every part of a deletion or restore", async () => {
        const date = "2024-04-02";
        const lamp = await createVariant("11W");
        await move(lamp, date, "add", { Cap: 3, Driver: 4 });
        await move(lamp, date, "subtract", { Driver: 9 });
        const [addition, subtraction] = (await readDay(date)).partsOfWatts;
        const blocked = await remove(addition);
        assert.equal(blocked.status, 409);
        assert.match(blocked.body.message, /Driver/);
        assert.deepEqual(await stock(lamp), [13, 1]);
        const removal = await remove(subtraction);
        assert.equal(removal.status, 200);
        assert.deepEqual(await stock(lamp), [13, 10]);
        await move(lamp, date, "subtract", { Driver: 2 });
        assert.equal((await restore(removal.body.deletionId)).status, 409);
        assert.deepEqual(await stock(lamp), [13, 8]);
        assert.equal((await readDay(date)).partsOfWatts.length, 2);
        await move(lamp, date, "add", { Driver: 1 });
        assert.equal((await restore(removal.body.deletionId)).status, 200);
        assert.deepEqual(await stock(lamp), [13, 0]);
    });

    await t.test("concurrent clicks apply once and empty days leave the active date list", async () => {
        const date = "2024-04-03";
        const lamp = await createVariant("12W");
        await move(lamp, date, "subtract", { Cap: 2 });
        const [row] = (await readDay(date)).partsOfWatts;
        const results = await Promise.all([remove(row), remove(row)]);
        assert.equal(results.filter((res) => res.status === 200).length, 1);
        assert.deepEqual(await stock(lamp), [10, 6]);
        const dates = async () => (await api("GET", "/parts-history/dates", undefined, admin.cookie))
            .body.dates.map((entry) => entry.slice(0, 10));
        assert.equal((await dates()).includes(date), false);
        const id = results.find((res) => res.status === 200).body.deletionId;
        const restored = await Promise.all([restore(id), restore(id)]);
        assert.equal(restored.filter((res) => res.status === 200).length, 1);
        assert.equal((await dates()).includes(date), true);
        assert.deepEqual(await stock(lamp), [8, 6]);
    });

    await t.test("old history requires a unique variant and restore will not touch a replacement", async () => {
        const date = "2024-04-04";
        const lamp = await createVariant("13W");
        const duplicate = await createVariant("13W");
        await PartsHistory.create({ date, partsOfWatts: [{
            watts: "13W", typeName: "Lamp", arithType: "add", price: 400,
            parts: [{ partsName: "Driver", quantity: 1 }],
        }] });
        assert.equal((await move(duplicate, date, "add", { Driver: 2 })).status, 200);
        const cards = (await readDay(date)).partsOfWatts;
        assert.equal(cards.length, 2);
        const row = cards.find((card) => !card.productId);
        assert.equal((await remove(row)).status, 409);
        assert.deepEqual(await stock(lamp), [10, 6]);
        assert.deepEqual(await stock(duplicate), [10, 8]);
        await duplicate.deleteOne();
        const removal = await remove(row);
        assert.equal(removal.status, 200);
        assert.deepEqual(await stock(lamp), [10, 5]);
        await lamp.deleteOne();
        const replacement = await createVariant("13W");
        assert.equal((await restore(removal.body.deletionId)).status, 409);
        assert.deepEqual(await stock(replacement), [10, 6]);
    });

    await t.test("a failed history save keeps both the card and the original parts quantities", async (t) => {
        const date = "2024-04-05";
        const lamp = await createVariant("14W");
        await move(lamp, date, "add", { Cap: 2 });
        const [row] = (await readDay(date)).partsOfWatts;
        t.mock.method(PartsHistory.prototype, "save", async () => { throw new Error("History unavailable"); });
        assert.equal((await remove(row)).status, 500);
        assert.equal((await move(lamp, date, "add", { Cap: 1 })).status, 500);
        assert.deepEqual(await stock(lamp), [12, 6]);
        assert.deepEqual((await readDay(date)).partsOfWatts, [row]);
    });

    await t.test("concurrent OTP verify attempts cannot bypass the 5-attempt lockout", async () => {
        const otpSend = await api("POST", "/users/me/email-otp", {
            email: "new-factory@example.com",
            currentPassword: password,
        }, factory.cookie);
        assert.equal(otpSend.status, 200);
        const realOtp = messages.at(-1).text.match(/\d{6}/)[0];
        const wrongOtp = realOtp === "000000" ? "111111" : "000000";

        const attempts = await Promise.all(
            Array.from({ length: 6 }, () =>
                api("POST", "/users/me/email-otp/verify", { otp: wrongOtp }, factory.cookie)
            )
        );
        const statuses = attempts.map((r) => r.status).sort((a, b) => a - b);
        assert.deepEqual(statuses, [400, 400, 400, 400, 410, 429]);

        // Even the real OTP is now invalidated.
        const afterLockout = await api("POST", "/users/me/email-otp/verify", { otp: realOtp }, factory.cookie);
        assert.equal(afterLockout.status, 410);
    });

    await t.test("password reset revokes existing session records in MongoDB", async () => {
        const countBefore = messages.length;
        const forgot = await api("POST", "/auth/forgot-password", { email: "admin-user@example.com" });
        assert.equal(forgot.status, 202);
        for (let i = 0; i < 100 && messages.length === countBefore; i++) await delay(20);
        const link = new URL(messages[countBefore].text.split("\n")[1]);
        const token = new URLSearchParams(link.hash.slice(1)).get("token");

        const sessions = mongoose.connection.collection("sessions");
        assert.ok((await sessions.countDocuments({ session: { $regex: admin.id } })) >= 1);

        const reset = await api("POST", "/auth/reset-password", { token, newPassword: "BrandNewPassword123" });
        assert.equal(reset.status, 200);
        assert.equal(await sessions.countDocuments({ session: { $regex: admin.id } }), 0);
    });
});
