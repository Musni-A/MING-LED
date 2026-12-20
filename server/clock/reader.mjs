import { gzipSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import { copyFileSync, constants, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { clockSettings, ClockError, readK1000 } from "./k1000.mjs";

const config = new URL(".env", import.meta.url);

export function readerSettings(env = process.env) {
    const token = env.ATTENDANCE_READER_TOKEN?.trim() ?? "";
    if (token.length < 32) throw new Error("Set ATTENDANCE_READER_TOKEN on the PC and on Render.");
    const api = new URL(env.SERVER_API);
    const test = api.protocol === "http:" && ["127.0.0.1", "localhost"].includes(api.hostname);
    if ((!test && api.protocol !== "https:") || api.search || api.hash || api.username || api.password ||
        !/^\/api\/?$/.test(api.pathname)) throw new Error("SERVER_API must be the HTTPS API address ending in /api.");
    return { api: api.origin + "/api/attendance/reader", token, clock: clockSettings(env) };
}

export async function poll(settings) {
    const post = async (path, payload) => {
        const headers = { Authorization: "Bearer " + settings.token };
        if (payload) {
            headers["Content-Type"] = "application/json";
            headers["Content-Encoding"] = "gzip";
        }
        const response = await fetch(settings.api + path, {
            method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(payload ? 610000 : 75000),
            body: payload ? gzipSync(JSON.stringify(payload)) : undefined,
        });
        if (!response.ok) throw new Error("Server returned HTTP " + response.status +
            (response.status === 401 ? ". Check ATTENDANCE_READER_TOKEN." : ". Check the API deployment."));
        return response;
    };
    const response = await post("/poll");
    if (response.status === 204) return "idle";
    const { request } = await response.json();
    if (typeof request !== "string" || !/^[a-f0-9-]{36}$/.test(request)) throw new Error("Invalid server response.");
    const target = "/" + request + "/result";
    let data;
    try {
        data = await readK1000(settings.clock);
    } catch (failure) {
        const error = failure instanceof ClockError && /key/i.test(failure.message) ? "key"
            : failure instanceof ClockError && /incomplete/.test(failure.message) ? "data" : "connection";
        await post(target, { error });
        return error;
    }
    // Only PINs, names and wall times leave the PC. The clock address and
    // Comm Key are never received from or transmitted to the hosted service.
    await post(target, {
        deviceUsers: data.deviceUsers,
        logs: data.logs.map(row => [row.deviceUserId, row.recordTime]),
    });
    return "complete";
}

async function main() {
    if (!existsSync(config)) {
        copyFileSync(new URL(".env.example", import.meta.url), config, constants.COPYFILE_EXCL);
        const template = readFileSync(config, "utf8");
        writeFileSync(config, template.replace(/^ATTENDANCE_READER_TOKEN=$/m,
            "ATTENDANCE_READER_TOKEN=" + randomBytes(32).toString("hex")));
        console.log("Created .env beside the reader. Enter the clock details, copy ATTENDANCE_READER_TOKEN to Render, and start again.");
        return;
    }
    process.loadEnvFile(config);
    const settings = readerSettings();
    console.log("Waiting for the Attendance page. Keep this window open while syncing.");
    let previous;
    for (;;) {
        let state;
        try {
            state = await poll(settings);
            if (state === "complete") console.log("Attendance synced.");
            else if (state !== "idle") console.warn("Clock read failed. Check the " + state + " and refresh Attendance.");
            else if (previous === "offline") console.log("Connected to the server.");
        } catch (error) {
            state = "offline";
            if (previous !== state) console.warn(error.message, "Retrying automatically.");
        }
        previous = state;
        await delay(state === "offline" ? 15000 : 5000);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
