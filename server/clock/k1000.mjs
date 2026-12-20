import { createConnection, isIPv4 } from "node:net";
import { once } from "node:events";

// K1000 standalone TCP. Only connection, authentication and read commands.
const CONNECT = 1000, EXIT = 1001, AUTH = 1102;
const PREPARE = 1500, DATA = 1501, FREE_BUFFER = 1502, REQUEST = 1503, READ_CHUNK = 1504;
const OK = 2000, NEED_KEY = 2005;
const MAGIC = 0x7d825050, MAX_BYTES = 16 * 1024 * 1024, CHUNK = 65472;
const LOGS = Buffer.from([1, 13, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const USERS = Buffer.from([1, 9, 0, 5, 0, 0, 0, 0, 0, 0, 0]);

export class ClockError extends Error {
    constructor(message, status = 502) {
        super(message);
        this.status = status;
    }
}

export function clockSettings(env = process.env) {
    const host = env.ZKTECO_DEVICE_IP?.trim();
    const port = Number(env.ZKTECO_DEVICE_PORT?.trim() || 4370);
    const key = env.ZKTECO_COMM_KEY?.trim() || "";
    if (!isIPv4(host || "")) throw new ClockError("Set ZKTECO_DEVICE_IP to the clock's local IPv4 address.", 503);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new ClockError("Set a valid ZKTECO_DEVICE_PORT on the office PC.", 503);
    }
    if (key && (!/^\d+$/.test(key) || Number(key) > 0xffffffff)) {
        throw new ClockError("Check the numeric ZKTECO_COMM_KEY on the office PC.", 503);
    }
    return { host, port, key };
}

function unsupported() {
    return new ClockError("The clock returned incomplete or unsupported K1000 records. Try again.");
}

// Same session-bound response as the project's standalone clock reader.
// The Comm Key is used locally, only when the configured clock requests it.
function authResponse(key, session) {
    let value = Number(key);
    let reversed = 0;
    for (let bit = 0; bit < 32; bit++) {
        reversed = (reversed << 1) | (value & 1);
        value >>>= 1;
    }
    const mixed = (reversed + session) ^ 0x4f534b5a;
    const response = Buffer.alloc(4);
    response.writeUInt32LE((((mixed << 16) | (mixed >>> 16)) ^ 0x32323232) >>> 0);
    response[2] = 50;
    return response;
}

function connection(socket) {
    const stream = socket[Symbol.asyncIterator]();
    let pending = Buffer.alloc(0);
    let session = 0, sequence = 0;

    // A TCP read may contain part of a frame or multiple complete frames.
    async function read(size) {
        const bytes = Buffer.alloc(size);
        let offset = 0;
        while (offset < size) {
            if (!pending.length) {
                const chunk = await stream.next();
                if (chunk.done) throw unsupported();
                pending = chunk.value;
            }
            const n = pending.copy(bytes, offset);
            pending = pending.subarray(n);
            offset += n;
        }
        return bytes;
    }

    async function receive() {
        const header = await read(8);
        const length = header.readUInt32LE(4);
        if (header.readUInt32LE(0) !== MAGIC || length < 8 || length > MAX_BYTES + 8) throw unsupported();
        const frame = await read(length);
        return {
            command: frame.readUInt16LE(0), session: frame.readUInt16LE(4),
            sequence: frame.readUInt16LE(6), data: frame.subarray(8),
        };
    }

    function send(command, payload = Buffer.alloc(0)) {
        const packet = Buffer.alloc(16 + payload.length);
        packet.writeUInt32LE(MAGIC);
        packet.writeUInt32LE(packet.length - 8, 4);
        packet.writeUInt16LE(command, 8);
        packet.writeUInt16LE(session, 12);
        packet.writeUInt16LE(sequence, 14);
        payload.copy(packet, 16);
        let sum = 0;
        for (let i = 8; i < packet.length; i += 2) {
            sum = (sum + packet[i] + ((packet[i + 1] || 0) << 8)) % 65535;
        }
        packet.writeUInt16LE(65534 - sum, 10);
        sequence = (sequence + 1) % 65535;
        packet.writeUInt16LE(sequence, 14);
        socket.write(packet);
    }

    async function connect(key) {
        send(CONNECT);
        const hello = await receive();
        session = hello.session;
        sequence = hello.sequence;
        if (hello.command === OK) return;
        if (hello.command !== NEED_KEY) throw new ClockError("The clock refused the connection.");
        if (!key) throw new ClockError("This clock requires ZKTECO_COMM_KEY in the office PC configuration.", 503);
        send(AUTH, authResponse(key, session));
        const result = await receive();
        if (result.command !== OK) throw new ClockError("The clock rejected the Comm Key. Check ZKTECO_COMM_KEY on the office PC.");
        sequence = result.sequence;
    }

    async function download(request) {
        send(REQUEST, request);
        let reply = await receive();
        // Some firmware acknowledges the previous transfer before the next reply.
        for (let n = 0; reply.command === OK && !reply.data.length && n < 3; n++) reply = await receive();
        if (reply.command === DATA) return reply.data;
        if (![OK, PREPARE].includes(reply.command) || reply.data.length < 4) throw unsupported();
        const size = reply.data.readUInt32LE(reply.data.length >= 5 ? 1 : 0);
        if (size < 4 || size > MAX_BYTES) throw unsupported();
        const bytes = Buffer.alloc(size);
        for (let start = 0; start < size; start += CHUNK) {
            const count = Math.min(CHUNK, size - start);
            const range = Buffer.alloc(8);
            range.writeUInt32LE(start);
            range.writeUInt32LE(count, 4);
            send(READ_CHUNK, range);
            let copied = 0;
            for (let n = 0; copied < count; n++) {
                if (n > 1024) throw unsupported();
                const block = await receive();
                if (block.command === PREPARE || block.command === OK) continue;
                if (block.command !== DATA || !block.data.length || block.data.length > count - copied) throw unsupported();
                copied += block.data.copy(bytes, start + copied);
            }
        }
        // Release just the temporary transfer buffer, never the clock's logs.
        send(FREE_BUFFER);
        return bytes;
    }

    return { connect, download, close: () => send(EXIT) };
}

function field(bytes, start, width) {
    return bytes.toString("utf8", start, start + width).split("\0", 1)[0].trim();
}

function records(bytes, width) {
    if (bytes.length < 4 || bytes.readUInt32LE(0) !== bytes.length - 4 ||
        (bytes.length - 4) % width !== 0) throw unsupported();
    const rows = [];
    for (let i = 4; i < bytes.length; i += width) rows.push(bytes.subarray(i, i + width));
    return rows;
}

const pad = value => String(value).padStart(2, "0");

function parseLogs(bytes) {
    return records(bytes, 40).map(row => {
        const deviceUserId = field(row, 2, 24);
        const value = row.readUInt32LE(27);
        const days = Math.floor(value / 86400);
        const date = [2000 + Math.floor(days / 372), pad(Math.floor(days / 31) % 12 + 1), pad(days % 31 + 1)].join("-");
        const parsed = new Date(date + "T00:00:00Z");
        if (!deviceUserId || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw unsupported();
        const time = [Math.floor(value / 3600) % 24, Math.floor(value / 60) % 60, value % 60].map(pad).join(":");
        return { deviceUserId, recordTime: date + "T" + time };
    });
}

export async function readK1000({ host, port, key }) {
    const socket = createConnection({ host, port });
    const timeout = () => socket.destroy(new ClockError("Clock read timed out. Check the office PC's connection to the K1000.", 504));
    socket.setTimeout(10000, timeout);
    const deadline = setTimeout(timeout, 120000);
    try {
        await once(socket, "connect");
        const clock = connection(socket);
        await clock.connect(key);
        const logs = parseLogs(await clock.download(LOGS));
        let deviceUsers;
        try {
            // Extract only employee IDs and names from 72-byte roster records.
            const users = await clock.download(USERS);
            deviceUsers = records(users, 72).map(row => ({
                userId: field(row, 48, 24), name: field(row, 11, 24),
            })).filter(user => user.userId);
        } catch {
            // Clocks that allow log reads but restrict the roster can still sync.
            deviceUsers = null;
        }
        if (!socket.destroyed) clock.close();
        return { logs, deviceUsers };
    } finally {
        clearTimeout(deadline);
        socket.destroy();
    }
}
