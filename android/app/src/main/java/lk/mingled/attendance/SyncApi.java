package lk.mingled.attendance;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

final class SyncApi {
    private SyncApi() {}

    static InetAddress privateAddress(String ip) throws IOException {
        if (!ip.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) throw new IOException("Enter the clock's local IPv4 address.");
        String[] values = ip.split("\\.");
        byte[] bytes = new byte[4];
        for (int i = 0; i < values.length; i++) {
            int n = Integer.parseInt(values[i]);
            if (n > 255 || !values[i].equals(Integer.toString(n))) throw new IOException("Invalid local IP address.");
            bytes[i] = (byte) n;
        }
        InetAddress address = InetAddress.getByAddress(bytes);
        if (!address.isSiteLocalAddress()) throw new IOException("Use a private local network address.");
        return address;
    }

    static URL endpoint(String base) throws IOException {
        URL url = new URL(base);
        if (url.getUserInfo() != null || url.getHost().isEmpty() || url.getQuery() != null ||
            url.getRef() != null || !url.getPath().matches("/api/?") || base.contains("\\")) {
            throw new IOException("Enter the server URL ending in /api.");
        }
        if (!url.getProtocol().equals("https")) {
            if (!url.getProtocol().equals("http")) throw new IOException("Use an HTTPS server URL.");
            try { privateAddress(url.getHost()); }
            catch (IOException e) { throw new IOException("Use HTTPS or the local computer's private IP address."); }
        }
        return new URL(url, "/api/attendance/android-sync");
    }

    static String code(String value) {
        return value.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
    }

    static LocalDate date(String code) throws IOException {
        if (!code.matches("[0-9]{8}-[A-F0-9]{16}")) throw new IOException("Paste the complete code from Attendance.");
        try { return LocalDate.parse(code.substring(0, 8), DateTimeFormatter.BASIC_ISO_DATE); }
        catch (RuntimeException e) { throw new IOException("The sync code has an invalid date."); }
    }

    static String upload(URL endpoint, String code, List<String[]> punches) throws Exception {
        JSONObject body = new JSONObject().put("date", date(code).toString());
        JSONArray events = new JSONArray();
        for (String[] pair : punches) events.put(new JSONArray().put(pair[0]).put(pair[1]));
        byte[] payload = body.put("punches", events).toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection connection = (HttpURLConnection) endpoint.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(30000);
        connection.setReadTimeout(60000);
        connection.setUseCaches(false);
        connection.setRequestMethod("POST");
        connection.setRequestProperty("Content-Type", "application/json");
        connection.setRequestProperty("Authorization", "Bearer " + code);
        connection.setDoOutput(true);
        connection.setFixedLengthStreamingMode(payload.length);
        try {
            try (OutputStream out = connection.getOutputStream()) { out.write(payload); }
            int status = connection.getResponseCode();
            if (status == 401 || status == 403) throw new IOException("Create a new sync code for this date and retry.");
            if (status == 404) throw new IOException("Sync endpoint missing. Check the API address and server deployment.");
            if (status == 429) throw new IOException("Too many attempts. Wait ten minutes, then create a fresh code.");
            if (status != 200) throw new IOException("Server returned HTTP " + status + ". Check Attendance before retrying.");
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            try (InputStream in = connection.getInputStream()) {
                byte[] bytes = new byte[1024];
                for (int count; (count = in.read(bytes)) != -1;) {
                    if (buffer.size() + count > 16384) throw new IOException("Unexpected server response.");
                    buffer.write(bytes, 0, count);
                }
            }
            JSONObject result = new JSONObject(buffer.toString("UTF-8"));
            if (!result.getString("date").equals(date(code).toString())) throw new IOException("Unexpected sync date.");
            return result.getString("date") + " saved. " + result.getInt("present") + " present, " +
                result.getInt("unmatched") + " unlinked IDs. Refresh Attendance in MING LED.";
        } finally {
            connection.disconnect();
        }
    }
}
