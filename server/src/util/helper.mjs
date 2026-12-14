import bcrypt from "bcrypt";

export const PASSWORD_RULE = "Use at least 12 characters and no more than 72 UTF-8 bytes.";

export function validPassword(value) {
    return typeof value === "string" && Array.from(value).length >= 12 &&
        value.trim().length > 0 && Buffer.byteLength(value, "utf8") <= 72;
}

export function hashPassword(password) {
    return bcrypt.hash(password, 10);
}

export function comparePassword(plain, hashed) {
    return bcrypt.compare(plain, hashed);
}
