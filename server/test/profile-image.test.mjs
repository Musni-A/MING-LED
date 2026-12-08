import assert from "node:assert/strict";
import { test } from "node:test";
import { detectProfileImageFormat } from "../src/util/profileImage.mjs";

test("detectProfileImageFormat accepts supported image signatures", () => {
    assert.equal(
        detectProfileImageFormat({
            mimetype: "image/jpeg",
            buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
        }),
        "jpg"
    );
    assert.equal(
        detectProfileImageFormat({
            mimetype: "image/png",
            buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        }),
        "png"
    );
    assert.equal(
        detectProfileImageFormat({
            mimetype: "image/webp",
            buffer: Buffer.from("RIFF0000WEBP", "ascii"),
        }),
        "webp"
    );
});

test("detectProfileImageFormat rejects mismatched or unsupported files", () => {
    assert.equal(
        detectProfileImageFormat({
            mimetype: "image/png",
            buffer: Buffer.from("<svg></svg>"),
        }),
        null
    );
    assert.equal(
        detectProfileImageFormat({
            mimetype: "image/jpeg",
            buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        }),
        null
    );
    assert.equal(detectProfileImageFormat(null), null);
});
