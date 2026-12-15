package lk.mingled.attendance;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** Read-only ZKTeco TCP attendance pull. No roster, fingerprint or card data is requested. */
final class ClockReader {
    private static final int CONNECT = 1000, EXIT = 1001, AUTH = 1102, PREPARE = 1500, DATA = 1501;
    private static final int RELEASE_BUFFER = 1502, REQUEST = 1503, READ_CHUNK = 1504;
    private static final int OK = 2000, UNAUTHORIZED = 2005;
    private static final int MAGIC = 0x7d825050, MAX_BYTES = 16 * 1024 * 1024;
    private static final int RECORD_SIZE = 40, CHUNK = 65472;
    private static final byte[] ATTENDANCE = {1, 13, 0, 0, 0, 0, 0, 0, 0, 0, 0};
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm:ss", Locale.ROOT);

    private final DataInputStream input;
    private final OutputStream output;
    private int session, sequence;
    private long deadline;

    ClockReader(Socket socket) throws IOException {
        socket.setSoTimeout(10000);
        input = new DataInputStream(socket.getInputStream());
        output = socket.getOutputStream();
    }

    List<String[]> read(LocalDate selected, char[] commKey) throws IOException {
        deadline = System.nanoTime() + 120_000_000_000L;
        try {
            connect(commKey);
        } finally {
            Arrays.fill(commKey, '\0');
        }
        try {
            send(REQUEST, ATTENDANCE);
            Frame response = receive();
            if (response.command == DATA) return parse(response.data, selected);
            if (response.command != OK && response.command != PREPARE) throw unsupported();
            // Large log sets are served through a temporary read buffer.
            int sizeOffset = response.data.length >= 5 ? 1 : 0;
            if (response.data.length < 4) throw unsupported();
            int size = little(response.data).getInt(sizeOffset);
            if (size < 4 || size > MAX_BYTES) throw unsupported();
            byte[] bytes = new byte[size];
            for (int begin = 0; begin < size; begin += CHUNK) {
                int count = Math.min(CHUNK, size - begin);
                send(READ_CHUNK, little(new byte[8]).putInt(begin).putInt(count).array());
                int copied = 0;
                for (int n = 0; copied < count; n++) {
                    if (n > 1024) throw unsupported();
                    Frame block = receive();
                    if (block.command == PREPARE || block.command == OK) continue;
                    if (block.command != DATA || block.data.length == 0 || block.data.length > count - copied) {
                        throw unsupported();
                    }
                    System.arraycopy(block.data, 0, bytes, begin + copied, block.data.length);
                    copied += block.data.length;
                }
            }
            // Release only the temporary transfer buffer, never the clock's attendance log.
            send(RELEASE_BUFFER);
            return parse(bytes, selected);
        } finally {
            try { send(EXIT); } catch (IOException ignored) { /* socket closes at the caller */ }
        }
    }

    private void connect(char[] commKey) throws IOException {
        send(CONNECT);
        Frame hello = receive();
        session = hello.session;
        sequence = hello.reply;
        if (hello.command == OK) return;
        if (hello.command != UNAUTHORIZED) throw new IOException("The clock refused the connection.");
        if (commKey.length == 0) {
            throw new IOException("This clock requires a Comm Key. Enter it and tap Read punches again.");
        }
        byte[] response = authResponse(commKey, session);
        try {
            send(AUTH, response);
        } finally {
            Arrays.fill(response, (byte) 0);
        }
        Frame result = receive();
        if (result.command != OK) {
            throw new IOException("The clock rejected the Comm Key. Check it with your administrator.");
        }
        sequence = result.reply;
    }

    // ZKTeco standalone TCP authentication binds the numeric key to this clock session.
    private static byte[] authResponse(char[] digits, int session) throws IOException {
        long key = 0;
        for (char digit : digits) {
            if (digit < '0' || digit > '9') throw new IOException("The Comm Key must contain digits only.");
            key = key * 10 + (digit - '0');
            if (key > 0xffffffffL) throw new IOException("Comm Key is outside the supported numeric range.");
        }
        int mixed = (Integer.reverse((int) key) + session) ^ 0x4f534b5a;
        int ticks = 50;
        int word = Integer.rotateLeft(mixed, 16) ^ (ticks * 0x01010101);
        byte[] response = little(new byte[4]).putInt(word).array();
        response[2] = (byte) ticks;
        return response;
    }

    static List<String[]> parse(byte[] data, LocalDate selected) throws IOException {
        if (data.length < 4 || (data.length - 4) % RECORD_SIZE != 0) throw unsupported();
        ByteBuffer bytes = little(data);
        if (bytes.getInt(0) != data.length - 4) throw unsupported();
        List<String[]> punches = new ArrayList<>();
        for (int i = 4; i < data.length; i += RECORD_SIZE) {
            long timestamp = Integer.toUnsignedLong(bytes.getInt(i + 27));
            int seconds = (int) (timestamp % 86400);
            int days = (int) (timestamp / 86400);
            LocalDate date;
            try {
                date = LocalDate.of(2000 + days / 372, days / 31 % 12 + 1, days % 31 + 1);
            } catch (DateTimeException e) {
                throw unsupported();
            }
            if (!date.equals(selected)) continue;
            int length = 0;
            while (length < 24 && data[i + 2 + length] != 0) length++;
            String pin = new String(data, i + 2, length, StandardCharsets.US_ASCII).trim();
            if (!pin.matches("[A-Za-z0-9_.-]{1,24}")) throw unsupported();
            if (punches.size() >= 15000) throw new IOException("Too many punches for one day.");
            punches.add(new String[]{pin, TIME.format(LocalTime.ofSecondOfDay(seconds))});
        }
        return punches;
    }

    private static ByteBuffer little(byte[] bytes) {
        return ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
    }

    private void send(int command, byte... payload) throws IOException {
        byte[] packet = new byte[16 + payload.length];
        ByteBuffer message = little(packet);
        message.putInt(MAGIC).putInt(8 + payload.length).putShort((short) command).putShort((short) 0)
            .putShort((short) session).putShort((short) sequence).put(payload);
        int sum = 0;
        for (int i = 8; i < packet.length; i += 2) {
            sum += i + 1 < packet.length ? message.getShort(i) & 0xffff : packet[i] & 0xff;
            sum %= 65535;
        }
        message.putShort(10, (short) (65534 - sum));
        sequence = (sequence + 1) % 65535;
        message.putShort(14, (short) sequence);
        try {
            output.write(packet);
            output.flush();
        } finally {
            if (command == AUTH) Arrays.fill(packet, (byte) 0);
        }
    }

    private Frame receive() throws IOException {
        if (System.nanoTime() > deadline) throw new IOException("Clock transfer exceeded two minutes.");
        byte[] header = new byte[8];
        input.readFully(header);
        ByteBuffer prefix = little(header);
        if (prefix.getInt() != MAGIC) throw unsupported();
        int size = prefix.getInt();
        if (size < 8 || size > MAX_BYTES) throw unsupported();
        byte[] frame = new byte[size];
        input.readFully(frame);
        ByteBuffer parsed = little(frame);
        int command = parsed.getShort(0) & 0xffff;
        return new Frame(command, parsed.getShort(4) & 0xffff, parsed.getShort(6) & 0xffff,
            Arrays.copyOfRange(frame, 8, size));
    }

    private static IOException unsupported() {
        return new IOException("Incomplete or unsupported clock data. No punches were uploaded.");
    }

    private static final class Frame {
        final int command, session, reply;
        final byte[] data;
        Frame(int command, int session, int reply, byte[] data) {
            this.command = command;
            this.session = session;
            this.reply = reply;
            this.data = data;
        }
    }
}
