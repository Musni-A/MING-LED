import assert from "node:assert/strict";
import { test } from "node:test";
import { clockSettings, readK1000 } from "../clock/k1000.mjs";
import { fakeClock } from "./fixtures/k1000.mjs";

test("clock settings are validated on the office PC before connecting", () => {
    const env = { ZKTECO_DEVICE_IP: "192.168.0.15" };
    assert.equal(clockSettings(env).port, 4370);
    assert.throws(() => clockSettings({}), /DEVICE_IP/);
    assert.throws(() => clockSettings({ ...env, ZKTECO_DEVICE_PORT: "99999" }), /PORT/);
    assert.throws(() => clockSettings({ ...env, ZKTECO_COMM_KEY: "123X" }), /COMM_KEY/);
});

test("direct K1000 reads support the Comm Key, fragmented frames and chunked transfers", async t => {
    const clock = await fakeClock();
    t.after(clock.close);
    const first = await readK1000(clock.settings);
    assert.deepEqual(first.logs.map(row => [row.deviceUserId, row.recordTime]), clock.logs);
    assert.deepEqual(first.deviceUsers.map(row => [row.userId, row.name]), clock.users);
    assert.ok(!JSON.stringify(first).includes("private"));
    clock.chunked = true;
    clock.protected = false;
    assert.deepEqual(await readK1000({ ...clock.settings, key: "" }), first);
    assert.equal(clock.commands.filter(c => c === 1102).length, 1);
    assert.equal(clock.commands.filter(c => c === 1504).length, 2);
});

test("missing or rejected keys stop immediately and malformed transfers do not become empty attendance", async t => {
    const clock = await fakeClock();
    t.after(clock.close);
    await assert.rejects(readK1000({ ...clock.settings, key: "" }), /requires/);
    await assert.rejects(readK1000({ ...clock.settings, key: "1" }), /rejected/);
    assert.deepEqual(clock.commands, [1000, 1000, 1102]);
    clock.truncate = true;
    await assert.rejects(readK1000(clock.settings), /incomplete/);
    clock.truncate = false;
    clock.hideRoster = true;
    assert.equal((await readK1000(clock.settings)).deviceUsers, null);
});

test("a multi-chunk history includes both the first and last record", async t => {
    const clock = await fakeClock();
    t.after(clock.close);
    clock.chunked = true;
    clock.logs = Array.from({ length: 4000 }, (_, i) => [String(i), "2026-12-10T09:15:07"]);
    const { logs } = await readK1000(clock.settings);
    assert.equal(logs.length, 4000);
    assert.equal(logs[0].deviceUserId, "0");
    assert.equal(logs.at(-1).deviceUserId, "3999");
    assert.equal(clock.commands.filter(command => command === 1504).length, 4);
});
