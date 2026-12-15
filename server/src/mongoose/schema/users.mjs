import mongoose from 'mongoose';

export const DEPARTMENT_ROLES = {
    Admin: ["Admin"],
    "Store-keeper": ["Component-parts-SK", "Finishing-goods-SK"],
    Factory: ["Factory-Staff"],
};

const usersSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    username: {
        type: String,
        required: true,
        trim: true,
        unique: true
    },
    email: {
        type: String,
        trim: true,
        lowercase: true,
        unique: true,
        sparse: true
    },
    emailVerifiedAt: {
        type: Date,
        default: null
    },
    age: {
        type: Number,
        min: 16,
        max: 100,
        validate: { validator: (value) => value == null || Number.isInteger(value), message: "Age must be a whole number." },
        default: null
    },
    address: {
        type: String,
        trim: true,
        default: "Yet not set your address"
    },
    phoneNumber: {
        type: String,
        trim: true,
        match: [/^\d{10}$/, "Phone must be 10 digits."],
    },
    password: {
        type: String,
        required: true,
        select: false,
    },
    authVersion: { type: Number, default: 0, select: false },
    deactivatedAt: { type: Date, default: null, select: false },
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", select: false },
    adminChangeUntil: { type: Date, select: false },
    resetTokenHash: { type: String, select: false, index: true, sparse: true },
    resetExpiresAt: { type: Date, select: false },
    department: {
        type: String,
        required: true
    },
    jobRole: {
        type: String,
        required: true
    },
    deviceUserId: {
        type: String,
        maxlength: 32,
        trim: true
    },
    imageUrl: {
        type: String,
        default: null,
        trim: true
    },
}, {
    timestamps: true,
    toJSON: {
        transform(_doc, result) {
            delete result.password;
            delete result.authVersion;
            delete result.deactivatedAt;
            delete result.deactivatedBy;
            delete result.adminChangeUntil;
            delete result.resetTokenHash;
            delete result.resetExpiresAt;
            return result;
        },
    },
});

export const User = mongoose.model('User', usersSchema);
