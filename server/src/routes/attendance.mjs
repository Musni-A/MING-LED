
import { randomUUID, timingSafeEqual } from "node:crypto";
import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { isAuthenticated, requireRoles } from "../middleware/auth.mjs";
import { Attendance, ClockSync } from "../mongoose/schema/attendance.mjs";
import {
    attendanceSummary,
    getDateInTimeZone,
    getDateOneMonthAgoInTimeZone,
    isValidAttendanceDate,
} from "../util/attendance.mjs";
import { clockZone, parseHistory, rowsForDate, saveHistory } from "../util/clockHistory.mjs";

const router = Router();
export const readerRouter = Router();
const admin = [isAuthenticated, requireRoles("Admin")];
const clock = { _id: "k1000" };
const active = ["waiting", "reading", "saving"];
const secret = () => process.env.ATTENDANCE_READER_TOKEN?.trim() || "";
const configured = () => secret().length >= 32;
const errors = {
    key: "The clock requires a valid Comm Key. Check ZKTECO_COMM_KEY on the office PC.",
    connection: "The office PC can't reach the clock. Check its Wi-Fi, clock IP and TCP port.",
    data: "The K1000 returned incomplete or unsupported records. Try refreshing.",
    save: "The import couldn't finish. Refresh to retry. Previously saved punches are preserved.",
};

function noCache(_req, res, next) {
    res.set("Cache-Control", "no-store");
    next();
}
router.use("/attendance", noCache);
readerRouter.use(noCache);

function progress(sync) {
    const timedOut = sync && active.includes(sync.state) && sync.deadline <= new Date();
    const state = timedOut ? "failed" : sync?.state ?? "idle";
    const message = timedOut
        ? sync.state === "waiting" ? "The office reader didn't respond. Start it on the K1000 network and refresh."
            : "Clock sync timed out. Check the office PC and refresh."
        : sync?.message;
    return { state, message, completed: sync?.completed, punchCount: sync?.punchCount, dateCount: sync?.dateCount };
}

// Opening Attendance starts one import, shared by concurrent admin tabs.
// The PC only makes outbound requests and has no admin session.
router.post("/attendance/sync", admin, rateLimit({ windowMs: 60_000, limit: 30 }), async (req, res) => {
    if (!req.is("application/json")) return res.sendStatus(415);
    if (!configured()) return res.status(503).json({ message: "Configure ATTENDANCE_READER_TOKEN on the server and office PC." });
    let sync;
    try {
        sync = await ClockSync.findOneAndUpdate({
            ...clock, $or: [{ state: { $nin: active } }, { deadline: { $lte: new Date() } }],
        }, {
            $set: { state: "waiting", request: randomUUID(), deadline: new Date(Date.now() + 25_000) },
            $unset: { message: 1 },
        }, { upsert: true, returnDocument: "after" });
    } catch (error) {
        if (error.code !== 11000) throw error;
        sync = await ClockSync.findOne(clock);
    }
    res.status(202).json(progress(sync));
});

router.get("/attendance/sync", admin, async (_req, res) => {
    res.json(progress(await ClockSync.findOne(clock)));
});

router.get("/attendance", admin, async (req, res) => {
    const timeZone = clockZone();
    const now = new Date();
    const today = getDateInTimeZone(now, timeZone);
    const cutoffDate = getDateOneMonthAgoInTimeZone(now, timeZone);
    const date = req.query.date ?? today;
    if (typeof date !== "string" || !isValidAttendanceDate(date)) {
        return res.status(400).json({ message: "Choose a valid attendance date in YYYY-MM-DD format." });
    }

    const [sync, activeUserIds, dates] = await Promise.all([
        ClockSync.findOne(clock).select("+roster").lean(),
        Attendance.distinct("deviceUserId", {
            date: { $gte: cutoffDate, $lte: today },
            "punches.0": { $exists: true },
        }),
        Attendance.distinct("date", { "punches.0": { $exists: true } }),
    ]);
    const { rows, hasSaved, updated } = await rowsForDate(
        date, timeZone, sync, new Set(activeUserIds)
    );
    const ready = !!sync?.completed || hasSaved;
    const summary = attendanceSummary(date, timeZone, ready ? rows : [], "saved", sync?.completed || updated);
    res.json({ ...summary, availableDates: dates.sort().reverse(), ready });
});

readerRouter.use(rateLimit({ windowMs: 60_000, limit: 50 }), (req, res, next) => {
    const token = Buffer.from(req.get("Authorization") ?? "");
    const expected = Buffer.from("Bearer " + secret());
    if (!configured() || token.length !== expected.length || !timingSafeEqual(token, expected)) {
        return res.status(401).json({ message: "Office reader authorization failed." });
    }
    next();
});

readerRouter.post("/poll", async (_req, res) => {
    const job = await ClockSync.findOneAndUpdate(
        { ...clock, state: "waiting", deadline: { $gt: new Date() } },
        { $set: { state: "reading", deadline: new Date(Date.now() + 240_000) } },
        { returnDocument: "after" },
    );
    if (!job) return res.sendStatus(204);
    res.json({ request: job.request });
});

readerRouter.post("/:request/result", express.json({ limit: "28mb" }), async (req, res) => {
    const filter = { ...clock, request: req.params.request };
    const current = { ...filter, state: "reading", deadline: { $gt: new Date() } };
    const rejected = { message: "This read has already finished or expired." };
    const error = req.body?.error;
    if (typeof error === "string" && Object.hasOwn(errors, error)) {
        const failure = await ClockSync.updateOne(current, { $set: { state: "failed", message: errors[error] } });
        return failure.modifiedCount ? res.sendStatus(204) : res.status(409).json(rejected);
    }
    const history = parseHistory(req.body);
    if (!history) {
        await ClockSync.updateOne(current, { $set: { state: "failed", message: errors.data } });
        return res.status(400).json({ message: "Invalid clock data." });
    }
    const claim = await ClockSync.updateOne(current, {
        $set: { state: "saving", deadline: new Date(Date.now() + 10 * 60_000) },
    });
    if (!claim.modifiedCount) return res.status(409).json(rejected);
    try {
        await saveHistory(history);
        const result = {
            state: "complete", completed: new Date(), dateCount: history.days.size,
            punchCount: history.punchCount,
        };
        if (history.names) result.roster = Array.from(history.names, ([userId, name]) => ({ userId, name }));
        await ClockSync.updateOne(filter, { $set: result, $unset: { deadline: 1, message: 1 } });
        res.sendStatus(204);
    } catch (failure) {
        await ClockSync.updateOne(filter, { $set: { state: "failed", message: errors.save } });
        throw failure;
    }
});

export default router;
