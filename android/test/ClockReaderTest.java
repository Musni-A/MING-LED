package lk.mingled.attendance;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

/** In-memory clock with synthetic records. No network, device, or real key required. */
public final class ClockReaderTest {
    private static final LocalDate DAY = LocalDate.of(2026, 12, 9);
    private static final int SESSION = 0x5c2a;

    private static final class FakeClock extends Socket {
        final ByteArrayOutputStream replies = new ByteArrayOutputStream();
        final ByteArrayOutputStream writes = new ByteArrayOutputStream();

        FakeClock reply(int command, int number, byte... body) throws IOException {
            replies.write(ByteBuffer.allocate(16 + body.length).order(ByteOrder.LITTLE_ENDIAN)
                .putInt(0x7d825050).putInt(8 + body.length).putShort((short) command)
                .putShort((short) 0).putShort((short) SESSION).putShort((short) number).put(body).array());
            return this;
        }

        @Override public InputStream getInputStream() { return new ByteArrayInputStream(replies.toByteArray()); }
        @Override public OutputStream getOutputStream() { return writes; }
        @Override public void setSoTimeout(int timeout) {}

        void expect(int... commands) {
            ByteBuffer request = ByteBuffer.wrap(writes.toByteArray()).order(ByteOrder.LITTLE_ENDIAN);
            for (int command : commands) {
                check(request.getInt() == 0x7d825050);
                int length = request.getInt();
                int start = request.position();
                check(request.getShort() == command);
                if (command == 1102) {
                    check(length == 12);
                    check(request.getShort(start + 4) == SESSION);
                    check(request.getShort(start + 6) == 8);
                    // Fixed test vector for the dummy key and session in this fixture.
                    check(request.getInt(start + 8) == 0x2532e369);
                }
                request.position(start + length);
            }
            check(!request.hasRemaining());
        }
    }

    private static void check(boolean condition) {
        if (!condition) throw new AssertionError();
    }

    private static byte[] record() {
        ByteBuffer record = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        record.putInt(40);
        record.put(6, (byte) '7');
        record.putInt(31, (((26 * 12 + 11) * 31 + 8) * 24 * 60 + 510) * 60);
        return record.array();
    }

    private static void run(FakeClock clock, char[] key, String expectedError) throws Exception {
        try (FakeClock socket = clock) {
            List<String[]> rows = new ClockReader(socket).read(DAY, key);
            check(expectedError == null && rows.size() == 1);
            check(Arrays.equals(rows.get(0), new String[]{"7", "08:30:00"}));
        } catch (IOException e) {
            check(expectedError != null && e.getMessage().contains(expectedError));
        }
        check(Arrays.equals(key, new char[key.length]));
    }

    public static void main(String[] args) throws Exception {
        FakeClock protectedClock = new FakeClock().reply(2005, 7).reply(2000, 8).reply(1501, 9, record());
        run(protectedClock, "004217".toCharArray(), null);
        protectedClock.expect(1000, 1102, 1503, 1001);

        FakeClock openClock = new FakeClock().reply(2000, 1).reply(1501, 2, record());
        run(openClock, "004217".toCharArray(), null);
        openClock.expect(1000, 1503, 1001);

        FakeClock missing = new FakeClock().reply(2005, 7);
        run(missing, new char[0], "requires a Comm Key");
        missing.expect(1000);

        FakeClock rejected = new FakeClock().reply(2005, 7).reply(2005, 8);
        run(rejected, "004217".toCharArray(), "rejected the Comm Key");
        rejected.expect(1000, 1102);

        FakeClock invalid = new FakeClock().reply(2005, 7);
        run(invalid, "ABC".toCharArray(), "digits only");
        invalid.expect(1000);
        System.out.println("5 clock authentication checks passed.");
    }
}
