export const MAX_PROFILE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function detectProfileImageFormat(file) {
    if (!file || !Buffer.isBuffer(file.buffer)) return null;

    const { buffer, mimetype } = file;

    if (
        mimetype === "image/jpeg" &&
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
    ) {
        return "jpg";
    }

    if (mimetype === "image/png" && buffer.length >= PNG_SIGNATURE.length &&
        buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
        return "png";
    }

    if (
        mimetype === "image/webp" &&
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return "webp";
    }

    return null;
}
