import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import mongoose from "mongoose";
import { User } from "../src/mongoose/schema/users.mjs";
import { LightWatts } from "../src/mongoose/schema/lightWatts.mjs";
import { FinishingGoodsHistory } from "../src/mongoose/schema/finishingGoodsHistory.mjs";
import { hashPassword } from "../src/util/helper.mjs";

const testUri = process.env.MING_TEST_MONGO_URI;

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
        assert.equal(await FinishingGoodsHistory.countDocuments(), 0);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 6);
    });

    await t.test("saves individual receipts and sales without replacing prior history or parts", async () => {
        const result = await single({ ...receipt, expectedQuantity: 6, expectedPrice: 100, reason: " Batch A ", parts: [], watts: "Other" });
        assert.equal(result.status, 200);
        assert.deepEqual((await result.json()).updated, [{ _id: bulb.id, quantity: 10, price: 100 }]);
        assert.equal((await single({ ...receipt, price: 110 }, admin)).status, 200);
        assert.equal((await single(sale)).status, 200);
        assert.equal((await single(sale)).status, 200);
        const updated = await LightWatts.findById(bulb.id);
        assert.equal(updated.quantity, 10);
        assert.equal(updated.price, 110);
        assert.equal(updated.parts[0].quantity, 7);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 3);
        const response = await fetch(base + "/getFinishingGoodsHistory", { headers: { cookie: keeper } });
        const history = await response.json();
        assert.equal(history.length, 4);
        assert.equal(history[0].invoiceNumber, "INV-01");
        assert.equal(history[0].distributor, "Colombo");
        assert.equal(history[0].products[0].price, 110);
        assert.equal(history.at(-1).reason, "Batch A");
        assert.equal(history.at(-1).products[0].price, 100);
        assert.ok(history.every((entry) => entry.products.length === 1 && entry.products[0].watts === "9W"));
    });

    await t.test("validates the entire batch before changing stock", async () => {
        const rows = [bulb, panel].map((product) => ({ ...sale, productId: product.id }));
        assert.equal((await bulk([rows[0], rows[0]])).status, 400);
        assert.equal((await bulk([rows[0], { ...rows[1], quantity: 4 }])).status, 409);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 10);
        assert.equal((await bulk(rows)).status, 200);
        assert.equal((await LightWatts.findById(bulb.id)).quantity, 8);
        assert.equal((await LightWatts.findById(panel.id)).quantity, 1);
        assert.equal(await FinishingGoodsHistory.countDocuments(), 5);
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
        assert.equal(await FinishingGoodsHistory.countDocuments(), 6);
    });
});
