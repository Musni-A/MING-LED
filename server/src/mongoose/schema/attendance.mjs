import mongoose from "mongoose";

const attendanceSchema = new mongoose.Schema({
    source: {
        type: String,
        enum: ["device"],
        default: "device",
    },
    date: {
        type: String,
        required: true,
        match: /^\d{4}-\d{2}-\d{2}$/,
    },
    timeZone: {
        type: String,
        required: true,
    },
    deviceUserId: {
        type: String,
        required: true,
        trim: true,
    },
    deviceName: {
        type: String,
        default: "",
    },
    employeeName: {
        type: String,
        default: "",
    },
    department: {
        type: String,
        default: "",
    },
    mappingStatus: {
        type: String,
        enum: ["matched", "unmatched", "duplicate"],
        required: true,
    },
    status: {
        type: String,
        enum: ["No attendance", "Working", "On break", "Checked out"],
        required: true,
    },
    checkIn: {
        type: String,
        default: "",
    },
    breakOut: {
        type: String,
        default: "",
    },
    breakIn: {
        type: String,
        default: "",
    },
    checkOut: {
        type: String,
        default: "",
    },
    extraPunches: {
        type: Number,
        min: 0,
        default: 0,
    },
    extraPunchTimes: {
        type: [String],
        default: [],
    },
    punches: {
        type: [String],
        default: [],
    },
}, { timestamps: true });

attendanceSchema.index({ date: 1, deviceUserId: 1 }, { unique: true });

export const Attendance = mongoose.model("Attendance", attendanceSchema);

const clockSyncSchema = new mongoose.Schema({
    _id: String,
    request: String,
    state: { type: String, enum: ["waiting", "reading", "saving", "complete", "failed"] },
    deadline: Date,
    message: String,
    completed: Date,
    dateCount: Number,
    punchCount: Number,
    roster: {
        type: [new mongoose.Schema({ userId: String, name: String }, { _id: false })],
        select: false, default: undefined,
    },
});

export const ClockSync = mongoose.model("ClockSync", clockSyncSchema);
