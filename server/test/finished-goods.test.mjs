import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import mongoose from "mongoose";
import { User } from "../src/mongoose/schema/users.mjs";
import { LightWatts } from "../src/mongoose/schema/lightWatts.mjs";
import { FinishingGoodsHistory } from "../src/mongoose/schema/finishingGoodsHistory.mjs";
import { groupedHistory } from "../src/util/finishedGoodsHistory.mjs";
import { movementDay, parseMovementDate } from "../src/util/movementDate.mjs";
import { hashPassword } from "../src/util/helper.mjs";

const testUri = process.env.MING_TEST_MONGO_URI;

test("the next movement date becomes valid at midnight in Sri Lanka", () => {
    const before = movementDay(new Date("2026-12-14T18:29:59Z"));
    const after = movementDay(new Date("2026-12-14T18:30:00Z"));
    assert.match(parseMovementDate("2026-12-15", before).error, /future/);
    assert.deepEqual(parseMovementDate("2026-12-15", after), { date: "2026-12-15" });
    assert.deepEqual(parseMovementDate("", after), { date: "2026-12-15" });
});

test("history follows Colombo midnight and groups legacy records without changing the originals", () => {
    const entry = {
        arithType: "restock",
        products: [{ watts: "9W", typeName: "Bulb", quantity: 3, price: 100 }],
        date: new Date("2026-12-14T00:00:00Z"),
    };
    const previous = { ...entry, createdAt: new Date("2026-12-14T18:29:59Z") };
    const midnight = { ...entry, createdAt: new Date("2026-12-14T18:30:00Z") };
    const later = { ...entry, createdAt: new Date("2026-12-15T12:00:00Z") };
    const sale = { arithType: "sale", distributor: "Colombo", invoiceNumber: "001" };
    const grouped = groupedHistory([
        later, midnight, previous,
        { ...later, ...sale }, { ...midnight, ...sale }, { ...previous, ...sale },
    ]);
    assert.deepEqual(grouped.map((row) => [row.businessDay, row.arithType, row.products[0].quantity]), [
        ["2026-12-15", "restock", 6], ["2026-12-15", "sale", 6],
        ["2026-12-14", "restock", 3], ["2026-12-14", "sale", 3],
    ]);
    assert.equal(entry.products[0].quantity, 3);
});

test("finished goods API", { skip: !testUri }, async (t) => {
    assert.match(testUri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/);
    process.env.SESSION_SECRET = randomUUID();
    process.env.NODE_ENV = "test";
    const { createApp } = await import("../src/app.mjs");
    const dbName = "ming_goods_" + randomUUID().replaceAll("-", "");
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
    const password = randomUUID();
    const hash = await hashPassword(password);
    async function login(jobRole) {
        await User.create({ name: jobRole, username: jobRole, password: hash, department: "Test", jobRole });
        const result = await fetch(base + "/login", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: jobRole, password }),
        });
        assert.equal(result.status, 200);
        return result.headers.get("set-cookie").split(";")[0];
    }
    const admin = await login("Admin");
    const keeper = await login("Finishing-goods-SK");
    const staff = await login("Factory-Staff");
    const [bulb, panel, group] = await LightWatts.create([
        { typeName: "Bulb", watts: "9W", price: 100, quantity: 6, parts: [{ partsName: "Cap", quantity: 7 }] },
        { typeName: "Panel", watts: "9W", price: 220, quantity: 3 },
        { typeName: "Bulb", watts: "All watts" },
    ]);
    const patch = (path, data, cookie) => fetch(base + path, {
        method: "PATCH", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(data),
    });
    const single = (data, cookie = keeper, id = bulb.id) => patch("/updateProductStock/" + id, data, cookie);
    const bulk = (rows) => patch("/bulkUpdateProducts", rows, keeper);
    const receipt = { type: "restock", quantity: 4 };
    const sale = { type: "sale", invoiceNumber: " INV-01 ", distributor: "Colombo", quantity: 2 };
    const history = async () => (await fetch(base + "/getFinishingGoodsHistory", { headers: { cookie: admin } })).json();
    const change = (path, method, cookie, body) => fetch(base + "/finished-goods/history/" + path, {
        method, headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const remove = (row, cookie = admin) => change(row._id, "DELETE", cookie, { revision: row.revision });
    const deleted = (cookie = admin) => change("deleted", "GET", cookie);
    const restore = (id, cookie = admin) => change(id + "/restore", "POST", cookie);

    await t.test("rejects invalid movements and unauthorized writes", async () => {
        assert.equal((await single(receipt, "")).status, 401);
        assert.equal((await single(receipt, staff)).status, 403);
        assert.equal((await single({ ...receipt, price: 75 })).status, 403);
        assert.equal((await single(receipt, admin, "invalid")).status, 400);
        assert.equal((await single(receipt, admin, group.id)).status, 404);
        assert.equal((await single(receipt, admin, new mongoose.Types.ObjectId())).status, 404);
        for (const data of [{ type: "unknown", quantity: 3 }, { ...sale, invoiceNumber: " " },
            { ...sale, distributor: "" }, { ...receipt, price: -2 }, { ...receipt, reason: "x".repeat(251) },
            ...[0, -1, "3", 1.4].map((quantity) => ({ ...receipt, quantity }))]) {
            assert.equal((await single(data, admin)).status, 400);
        }
        assert.equal((await single({ ...sale, quantity: 7 })).status, 409);
        assert.equal((await single({ ...receipt, expectedQuantity: 5 })).status, 409);
        assert.equal((await single({ ...receipt, expectedPrice: 110 })).status, 409);
        for (const date of ["2025-02-29", "2026-04-31", "15/12/2026", "2026-12-15T12:00:00Z", 123, {}]) {
            assert.equal((await single({ ...receipt, date })).status, 400);
        }
        assert.equal((await bulk([
            { ...receipt, productId: bulb.id, date: "2024-02-29" },
            { ...receipt, productId: panel.id, date: "2024-03-01" },
        ])).status, 400);
        assert.equal(await FinishingGoodsHistory.countDocuments(), 0);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 6);
    });

    await t.test("future dates reject the entire movement before stock or history changes", async () => {
        const date = movementDay(new Date(Date.now() + 86400000));
        const restock = await single({ ...receipt, date, price: 125 }, admin);
        const delivery = await bulk([
            { ...sale, productId: bulb.id },
            { ...sale, productId: panel.id, date },
        ]);
        for (const result of [restock, delivery]) {
            assert.equal(result.status, 400);
            assert.match((await result.json()).message, /future/);
        }
        const product = await LightWatts.findById(bulb.id);
        assert.equal(product.quantity, 6);
        assert.equal(product.price, 100);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 3);
        assert.equal(await FinishingGoodsHistory.countDocuments(), 0);
    });

    await t.test("combines same-day receipts and matching sales, retaining unit prices, notes and parts", async () => {
        const result = await single({ ...receipt, expectedQuantity: 6, expectedPrice: 100, reason: " Batch A ", parts: [], watts: "Other" });
        assert.equal(result.status, 200);
        assert.deepEqual((await result.json()).updated, [{ _id: bulb.id, quantity: 10, price: 100 }]);
        assert.equal((await single({ ...receipt, date: "", price: 110, reason: "Batch B" }, admin)).status, 200);
        assert.equal((await single({ ...sale, date: movementDay() })).status, 200);
        assert.equal((await single(sale)).status, 200);
        const updated = await LightWatts.findById(bulb.id);
        assert.equal(updated.quantity, 10);
        assert.equal(updated.price, 110);
        assert.equal(updated.parts[0].quantity, 7);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 3);
        const response = await fetch(base + "/getFinishingGoodsHistory", { headers: { cookie: keeper } });
        const history = await response.json();
        assert.equal(await FinishingGoodsHistory.countDocuments(), 2);
        assert.equal(history.length, 2);
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
        assert.ok(history.every((entry) => entry.businessDay === today));
        assert.equal(history[0].invoiceNumber, "INV-01");
        assert.equal(history[0].distributor, "Colombo");
        assert.equal(history[0].products[0].price, 110);
        assert.equal(history[0].products[0].quantity, 4);
        assert.equal(history[1].reason, "Batch A\nBatch B");
        assert.deepEqual(history[1].products.map((line) => [line.price, line.quantity]), [[100, 4], [110, 4]]);
        assert.equal(history[1].products.reduce((sum, line) => sum + line.price * line.quantity, 0), 840);
    });

    await t.test("validates the entire batch before changing stock", async () => {
        const rows = [bulb, panel].map((product) => ({ ...sale, productId: product.id }));
        assert.equal((await bulk([rows[0], rows[0]])).status, 400);
        assert.equal((await bulk([rows[0], { ...rows[1], quantity: 4 }])).status, 409);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 10);
        assert.equal((await bulk(rows)).status, 200);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 8);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 1);
        assert.equal(await FinishingGoodsHistory.countDocuments(), 2);
        const invoice = await FinishingGoodsHistory.findOne({ invoiceNumber: "INV-01" });
        assert.deepEqual(invoice.products.map((line) => [line.typeName, line.quantity]), [["Bulb", 6], ["Panel", 2]]);
    });

    await t.test("a failed history write restores both stock and price", async (t) => {
        t.mock.method(FinishingGoodsHistory.prototype, "save", async () => { throw new Error("History unavailable"); });
        assert.equal((await single({ ...receipt, price: 120 }, admin)).status, 500);
        const unchanged = await LightWatts.findById(bulb.id);
        assert.equal(unchanged.quantity, 8);
        assert.equal(unchanged.price, 110);
    });

    await t.test("competing sales cannot sell the same units twice", async () => {
        const data = { ...sale, quantity: 8 };
        const results = await Promise.all([single(data), single(data)]);
        assert.deepEqual(results.map((res) => res.status).sort(), [200, 409]);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 0);
        assert.equal(await FinishingGoodsHistory.countDocuments(), 2);
        const invoice = await FinishingGoodsHistory.findOne({ invoiceNumber: "INV-01" });
        assert.equal(invoice.products.find((line) => line.typeName === "Bulb").quantity, 14);
    });

    await t.test("concurrent restocks and bulk additions merge each product exactly once", async () => {
        const results = await Promise.all([single(receipt), single(receipt, admin, panel.id)]);
        assert.deepEqual(results.map((result) => result.status), [200, 200]);
        const batch = [bulb, panel].map((product) => ({ ...receipt, productId: product.id }));
        assert.equal((await bulk(batch)).status, 200);
        const receipts = await FinishingGoodsHistory.find({ arithType: "restock" });
        assert.equal(receipts.length, 1);
        assert.deepEqual(receipts[0].products.map((line) => [line.typeName, line.price, line.quantity]), [
            ["Bulb", 100, 4], ["Bulb", 110, 12], ["Panel", 220, 8],
        ]);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 8);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 9);
    });

    await t.test("sales split on either distributor or invoice, including concurrent first saves", async () => {
        const otherInvoice = { ...sale, invoiceNumber: "INV-02" };
        const results = await Promise.all([single(otherInvoice), single(otherInvoice, admin, panel.id)]);
        assert.deepEqual(results.map((result) => result.status), [200, 200]);
        assert.equal((await single({ ...sale, distributor: "Badulla" })).status, 200);
        const invoices = await FinishingGoodsHistory.find({ arithType: "sale" });
        assert.equal(invoices.length, 3);
        assert.equal(invoices.find((row) => row.invoiceNumber === "INV-02").products.length, 2);
        assert.equal(invoices.find((row) => row.distributor === "Badulla").invoiceNumber, "INV-01");
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 4);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 7);
    });

    await t.test("chosen dates group single and bulk movements without changing the entry timestamp", async () => {
        const date = "2024-02-29";
        const first = await single({ ...receipt, date });
        assert.equal(first.status, 200);
        const { data } = await first.json();
        assert.equal(data.businessDay, date);
        assert.equal(data.date, date + "T00:00:00.000Z");
        assert.ok(new Date(data.createdAt) > new Date(data.date));
        assert.equal((await bulk([{ ...receipt, date, productId: bulb.id }])).status, 200);
        assert.equal((await single({ ...sale, date })).status, 200);
        assert.equal((await bulk([{ ...sale, date, productId: bulb.id }])).status, 200);
        assert.equal((await single({ ...sale, date: "2024-03-01" })).status, 200);
        const records = await FinishingGoodsHistory.find({ businessDay: date });
        assert.equal(records.length, 2);
        assert.equal(records.find((row) => row.arithType === "restock").products[0].quantity, 8);
        assert.equal(records.find((row) => row.arithType === "sale").products[0].quantity, 4);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 6);
        const response = await fetch(base + "/getFinishingGoodsHistory", { headers: { cookie: keeper } });
        const history = await response.json();
        assert.deepEqual(history.slice(-3).map((row) => row.businessDay), ["2024-03-01", date, date]);
    });

    await t.test("only admins can delete a displayed invoice and undo it once, keeping new sales", async () => {
        const matching = (row) => row.invoiceNumber === "INV-02";
        const invoice = (await history()).find(matching);
        assert.equal((await remove(invoice, "")).status, 401);
        assert.equal((await remove(invoice, keeper)).status, 403);
        assert.equal((await deleted(keeper)).status, 403);
        assert.equal((await remove({ ...invoice, revision: "old" })).status, 409);
        assert.equal((await remove(invoice)).status, 200);
        assert.equal((await history()).some(matching), false);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 8);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 9);
        const [entry] = await (await deleted()).json();
        assert.equal(entry.invoiceNumber, "INV-02");
        assert.equal(entry.products.length, 2);
        assert.equal((await restore(entry._id, keeper)).status, 403);
        assert.equal((await remove(invoice)).status, 404);
        const next = await single({ ...sale, invoiceNumber: "INV-02", quantity: 1 });
        assert.equal(next.status, 200);
        assert.equal((await next.json()).data.deletedMovements, undefined);
        assert.equal((await remove(invoice)).status, 409);
        assert.equal((await restore(entry._id)).status, 200);
        assert.equal((await restore(entry._id)).status, 404);
        assert.deepEqual(await (await deleted()).json(), []);
        assert.equal((await history()).find(matching).products.reduce((n, line) => n + line.quantity, 0), 5);
        const updated = await LightWatts.findById(bulb.id);
        assert.equal(updated.quantity, 5);
        assert.equal(updated.price, 110);
        assert.equal(updated.parts[0].quantity, 7);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 7);
    });

    await t.test("insufficient stock blocks deletion of the entire restock", async () => {
        const restock = (await history()).find((row) => row.arithType === "restock" && row.businessDay === "2024-02-29");
        const result = await remove(restock);
        assert.equal(result.status, 409);
        assert.match((await result.json()).message, /available/);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 5);
        assert.ok((await history()).some((row) => row._id === restock._id));
        assert.deepEqual(await (await deleted()).json(), []);
    });

    await t.test("deleting a day includes legacy entries and different prices, and undo restores its stock", async () => {
        const date = "2024-03-02";
        const lamp = await LightWatts.create({ typeName: "Lamp", watts: "5W", quantity: 2, price: 80 });
        await FinishingGoodsHistory.create({
            arithType: "restock", createdAt: new Date(date), reason: "Old",
            products: [{ typeName: "Lamp", watts: "5W", quantity: 2, price: 50 }],
        });
        assert.equal((await single({ ...receipt, date, reason: "New" }, admin, lamp.id)).status, 200);
        const matching = (row) => row.businessDay === date;
        const row = (await history()).find(matching);
        assert.equal(row.products.length, 2);
        const result = await remove(row);
        assert.equal(result.status, 200);
        assert.equal((await LightWatts.findById(lamp.id)).quantity, 0);
        assert.equal((await history()).some(matching), false);
        const removed = await (await deleted()).json();
        assert.equal(removed.length, 1);
        assert.equal(removed[0].products.length, 2);
        assert.equal((await restore(removed[0]._id)).status, 200);
        assert.equal((await LightWatts.findById(lamp.id)).quantity, 6);
        const restored = (await history()).find(matching);
        assert.equal(restored.products.length, 2);
        assert.equal(restored.reason, row.reason);
    });

    await t.test("competing deletes and restores each change stock exactly once", async () => {
        const date = "2024-03-03";
        const lamp = await LightWatts.create({ typeName: "Lamp", watts: "8W", quantity: 12, price: 80 });
        assert.equal((await single({ ...receipt, date }, admin, lamp.id)).status, 200);
        const row = (await history()).find((entry) => entry.businessDay === date);
        const removals = await Promise.all([remove(row), remove(row)]);
        assert.equal(removals.filter((res) => res.status === 200).length, 1);
        assert.equal((await LightWatts.findById(lamp.id)).quantity, 12);
        const entries = await (await deleted()).json();
        assert.equal(entries.length, 1);
        const restores = await Promise.all([restore(entries[0]._id), restore(entries[0]._id)]);
        assert.equal(restores.filter((res) => res.status === 200).length, 1);
        assert.equal((await LightWatts.findById(lamp.id)).quantity, 16);
        assert.deepEqual(await (await deleted()).json(), []);
    });

    await t.test("a failed deletion of a grouped day leaves all history and stock intact", async (t) => {
        const date = "2024-03-04";
        const lamp = await LightWatts.create({ typeName: "Lamp", watts: "12W", quantity: 10, price: 80 });
        for (const quantity of [2, 3]) {
            await FinishingGoodsHistory.create({
                arithType: "restock", createdAt: new Date(date),
                products: [{ typeName: "Lamp", watts: "12W", quantity, price: 50 }],
            });
        }
        const matching = (entry) => entry.businessDay === date;
        const row = (await history()).find(matching);
        const save = FinishingGoodsHistory.prototype.save;
        let attempts = 0;
        t.mock.method(FinishingGoodsHistory.prototype, "save", function (...args) {
            if (++attempts === 2) throw new Error("History unavailable");
            return save.apply(this, args);
        });
        assert.equal((await remove(row)).status, 500);
        assert.equal((await LightWatts.findById(lamp.id)).quantity, 10);
        assert.deepEqual(await (await deleted()).json(), []);
        assert.equal((await history()).find(matching).products[0].quantity, 5);
    });

    await t.test("undo never oversells stock or changes a newly created product with the same name", async () => {
        const lamp = await LightWatts.create({ typeName: "Desk", watts: "18W", quantity: 2, price: 125 });
        const invoiceNumber = "UNDO-01";
        assert.equal((await single({ ...sale, invoiceNumber }, admin, lamp.id)).status, 200);
        const row = (await history()).find((entry) => entry.invoiceNumber === invoiceNumber);
        const result = await remove(row);
        const { data } = await result.json();
        assert.equal(result.status, 200);
        assert.equal((await single({ ...sale, invoiceNumber: "UNDO-02" }, admin, lamp.id)).status, 200);
        assert.equal((await restore(data.deletionId)).status, 409);
        assert.equal((await LightWatts.findById(lamp.id)).quantity, 0);
        await LightWatts.findByIdAndDelete(lamp.id);
        const replacement = await LightWatts.create({ typeName: "Desk", watts: "18W", quantity: 10, price: 125 });
        assert.equal((await restore(data.deletionId)).status, 404);
        assert.equal((await LightWatts.findById(replacement.id)).quantity, 10);
        assert.equal((await (await deleted()).json()).length, 1);
    });
});
