import { createServer } from "node:net";
import { once } from "node:events";

// Synthetic standalone clock. Listens only on loopback. The session and
// expected reply use the project's existing dummy Comm Key test vector.
function frame(command, sequence, payload = Buffer.alloc(0)) {
    const bytes = Buffer.alloc(16 + payload.length);
    bytes.writeUInt32LE(0x7d825050);
    bytes.writeUInt32LE(payload.length + 8, 4);
    bytes.writeUInt16LE(command, 8);
    bytes.writeUInt16LE(0x5c2a, 12);
    bytes.writeUInt16LE(sequence, 14);
    payload.copy(bytes, 16);
    return bytes;
}

function records(list, width, write) {
    const data = Buffer.alloc(4 + width * list.length);
    data.writeUInt32LE(data.length - 4);
    list.forEach((value, index) => write(data.subarray(4 + width * index), value));
    return data;
}

export async function fakeClock() {
    const clock = {
        protected: true, chunked: false, connections: 0, commands: [],
        logs: [["0017", "2026-12-09T08:30:00"], ["42", "2026-12-08T17:25:11"]],
        users: [["0017", "Clock worker"], ["42", "Second worker"]],
    };
    const server = createServer(socket => {
        clock.connections++;
        let buffer = Buffer.alloc(0);
        let transfer;
        let authorized = !clock.protected;
        socket.on("error", () => socket.destroy());
        socket.on("data", chunk => {
            buffer = Buffer.concat([buffer, chunk]);
            while (buffer.length >= 16) {
                const length = 8 + buffer.readUInt32LE(4);
                if (buffer.length < length) break;
                const packet = buffer.subarray(0, length);
                buffer = buffer.subarray(length);
                const command = packet.readUInt16LE(8);
                const sequence = packet.readUInt16LE(14);
                clock.commands.push(command);
                if (command === 1000) {
                    socket.write(frame(authorized ? 2000 : 2005, 7));
                } else if (command === 1102) {
                    authorized = packet.length === 20 && packet.readUInt32LE(16) === 0x2532e369;
                    socket.write(frame(authorized ? 2000 : 2005, sequence));
                } else if (!authorized) {
                    socket.destroy();
                } else if (command === 1503) {
                    if (packet[17] === 13) {
                        transfer = records(clock.logs, 40, (row, [pin, date]) => {
                            const [y, m, d, h, min, s] = date.split(/\D/).map(Number);
                            row.write(pin, 2);
                            row.writeUInt32LE(((((y - 2000) * 12 + m - 1) * 31 + d - 1) * 86400) + h * 3600 + min * 60 + s, 27);
                        });
                        if (clock.truncate) transfer = transfer.subarray(0, transfer.length - 1);
                    } else if (packet[17] === 9) {
                        if (clock.hideRoster) {
                            socket.write(frame(2001, sequence));
                            continue;
                        }
                        transfer = records(clock.users, 72, (row, [pin, name]) => {
                            row.write("private", 3);
                            row.write(name, 11);
                            row.write(pin, 48);
                        });
                    } else return socket.destroy();
                    if (clock.chunked) {
                        const size = Buffer.alloc(5);
                        size.writeUInt32LE(transfer.length, 1);
                        socket.write(frame(2000, sequence, size));
                    } else {
                        const full = frame(1501, sequence, transfer);
                        socket.write(full.subarray(0, 3));
                        setImmediate(() => socket.write(full.subarray(3)));
                    }
                } else if (command === 1504) {
                    const start = packet.readUInt32LE(16);
                    const data = transfer.subarray(start, start + packet.readUInt32LE(20));
                    socket.write(Buffer.concat([
                        frame(1500, sequence), frame(1501, sequence, data.subarray(0, 2)),
                        frame(1501, sequence, data.subarray(2)), frame(2000, sequence),
                    ]));
                } else if (command === 1502) {
                    socket.write(frame(2000, sequence));
                } else if (command === 1001) {
                    socket.end();
                } else socket.destroy();
            }
        });
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    clock.settings = { host: "127.0.0.1", port: server.address().port, key: "004217" };
    clock.close = () => new Promise(resolve => server.close(resolve));
    return clock;
}
