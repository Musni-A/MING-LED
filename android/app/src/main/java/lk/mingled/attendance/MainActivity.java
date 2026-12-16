package lk.mingled.attendance;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final int navy = Color.rgb(18, 39, 56), blue = Color.rgb(30, 91, 205);
    private final int muted = Color.rgb(69, 89, 111);
    private EditText server, ip, port, commKey, code;
    private TextView status;
    private Button action, cancel;
    private ScrollView scroll;
    private SharedPreferences settings;
    private List<String[]> pending;
    private URL endpoint;
    private String token;
    private String pairedCode, pairedServer;
    private volatile boolean closed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        // Only a same-app activity started for a result can supply a grant.
        if (getPackageName().equals(getCallingPackage())) {
            pairedCode = getIntent().getStringExtra("syncCode");
            pairedServer = getIntent().getStringExtra("server");
        }
        settings = getSharedPreferences("connection", MODE_PRIVATE);
        scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.rgb(243, 247, 252));
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(20), dp(26), dp(20), dp(30));
        scroll.addView(page);
        text(page, "MING LED    /    K1000", 13, blue, true, 0);
        text(page, "Attendance sync", 28, navy, true, 6);
        if (pairedCode != null) {
            try {
                text(page, "Read punches for " + SyncApi.date(pairedCode) + " on the clock’s Wi-Fi.", 15, muted, false, 6);
            } catch (IOException e) {
                finish();
                return;
            }
        } else {
            text(page, "Connect to the clock’s Wi-Fi. Create a one-time code for the date you want on the Attendance page.", 15, muted, false, 6);
        }
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(16), dp(2), dp(16), dp(18));
        card.setBackground(box(Color.WHITE, 18));
        add(page, card, 18);
        ip = field(card, "Clock IP address", "192.168.1.100", InputType.TYPE_CLASS_PHONE);
        ip.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        ip.setText(settings.getString("ip", ""));
        port = field(card, "TCP port", "4370", InputType.TYPE_CLASS_NUMBER);
        port.setText(settings.getString("port", "4370"));
        commKey = field(card, "Clock Comm Key", "Only for protected clocks",
            InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        commKey.setSaveEnabled(false);
        commKey.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        commKey.setImeOptions(commKey.getImeOptions() | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        text(card, "Used only to connect to the clock. Cleared after each read attempt.", 13, muted, false, 5);
        if (pairedCode == null) {
            server = field(card, "Server API", "https://your-server.example/api",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
            server.setText(settings.getString("server", ""));
            code = field(card, "One-time sync code", "Paste code from Attendance",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
            code.setSaveEnabled(false);
            code.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        } else {
            text(card, "Upload destination", 14, navy, true, 16);
            text(card, pairedServer, 14, muted, false, 5);
        }
        status = text(card, "Only employee IDs and punch times for the selected day are uploaded.", 14, muted, false, 16);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        action = button(card, "Read punches", blue);
        action.setOnClickListener(v -> { if (pending == null) read(); else upload(); });
        cancel = button(card, "Discard and edit", muted);
        cancel.setVisibility(View.GONE);
        cancel.setOnClickListener(v -> reset("Preview discarded. No data sent.", false));
        setContentView(scroll);
    }

    private void read() {
        final InetAddress address;
        final int tcpPort;
        final LocalDate date;
        try {
            address = SyncApi.privateAddress(value(ip));
            tcpPort = Integer.parseInt(value(port));
            if (tcpPort < 1 || tcpPort > 65535) throw new NumberFormatException();
            endpoint = SyncApi.endpoint(pairedCode == null ? value(server) : pairedServer);
            token = pairedCode == null ? SyncApi.code(value(code)) : pairedCode;
            date = SyncApi.date(token);
        } catch (NumberFormatException e) {
            reset("Enter a valid TCP port.", true);
            return;
        } catch (IOException e) {
            reset(e.getMessage(), true);
            return;
        }
        SharedPreferences.Editor editor = settings.edit().putString("ip", value(ip)).putString("port", value(port));
        if (pairedCode == null) editor.putString("server", value(server));
        editor.apply();
        final char[] key = new char[commKey.length()];
        commKey.getText().getChars(0, key.length, key, 0);
        commKey.getText().clear();
        busy("Reading the clock for " + date + "…");
        worker.execute(() -> {
            try (Socket socket = wifiSocket()) {
                socket.connect(new InetSocketAddress(address, tcpPort), 5000);
                List<String[]> events = new ClockReader(socket).read(date, key);
                runOnUiThread(() -> {
                    if (closed) return;
                    if (events.isEmpty()) {
                        reset("No punches on " + date + ". Check the date and clock time. No data sent.", true);
                        return;
                    }
                    pending = events;
                    action.setEnabled(true);
                    action.setText("Upload " + events.size() + " punches");
                    cancel.setVisibility(View.VISIBLE);
                    String warning = endpoint.getProtocol().equals("http") ?
                        " Local HTTP is unencrypted. Use only on a trusted network." : "";
                    show(date + " · " + events.size() + " punches ready for " + endpoint.getAuthority() + "." + warning, false);
                });
            } catch (Exception e) {
                String message = e instanceof SocketTimeoutException || e instanceof java.net.SocketException ?
                    "Could not reach the clock. Check Wi-Fi, the K1000 address and TCP port." : e.getMessage();
                runOnUiThread(() -> reset(message == null ? "Clock read failed. No data sent." : message, true));
            } finally {
                // Also clear the key if Wi-Fi or TCP setup fails before reaching ClockReader.
                Arrays.fill(key, '\0');
            }
        });
    }

    private Socket wifiSocket() throws IOException {
        ConnectivityManager networks = getSystemService(ConnectivityManager.class);
        for (Network network : networks.getAllNetworks()) {
            NetworkCapabilities caps = networks.getNetworkCapabilities(network);
            if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                return network.getSocketFactory().createSocket();
            }
        }
        throw new IOException("Connect to the same Wi-Fi network as the K1000.");
    }

    private void upload() {
        final List<String[]> events = pending;
        final String syncCode = token;
        final URL target = endpoint;
        busy("Uploading to your MING LED server…");
        worker.execute(() -> {
            try {
                String message = SyncApi.upload(target, syncCode, events);
                runOnUiThread(() -> {
                    if (closed) return;
                    if (pairedCode != null) {
                        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
                        setResult(RESULT_OK);
                        finish();
                        return;
                    }
                    code.setText("");
                    reset(message, false);
                });
            } catch (Exception e) {
                String message = e instanceof IOException && e.getMessage() != null ? e.getMessage() :
                    "Could not confirm the upload. Check the server API and Attendance before retrying.";
                runOnUiThread(() -> reset(message, true));
            }
        });
    }

    private void busy(String message) {
        for (View field : new View[]{ip, port, commKey, server, code, action}) if (field != null) field.setEnabled(false);
        cancel.setVisibility(View.GONE);
        action.setText("Please wait…");
        show(message, false);
    }

    private void reset(String message, boolean error) {
        if (closed) return;
        pending = null;
        token = null;
        for (View field : new View[]{ip, port, commKey, server, code, action}) if (field != null) field.setEnabled(true);
        action.setText("Read punches");
        cancel.setVisibility(View.GONE);
        show(message, error);
    }

    private void show(String message, boolean error) {
        status.setText(message);
        status.setTextColor(error ? Color.rgb(174, 40, 47) : navy);
        scroll.post(() -> scroll.fullScroll(View.FOCUS_DOWN));
    }

    private int dp(int units) { return Math.round(units * getResources().getDisplayMetrics().density); }
    private String value(EditText field) { return field.getText().toString().trim(); }

    private GradientDrawable box(int color, int radius) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(radius));
        return background;
    }

    private void add(LinearLayout parent, View view, int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(top);
        parent.addView(view, params);
    }

    private TextView text(LinearLayout parent, String value, int size, int color, boolean bold, int top) {
        TextView item = new TextView(this);
        item.setText(value);
        item.setTextSize(size);
        item.setTextColor(color);
        if (bold) item.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        add(parent, item, top);
        return item;
    }

    private EditText field(LinearLayout parent, String label, String hint, int type) {
        TextView title = text(parent, label, 14, navy, true, 14);
        EditText input = new EditText(this);
        input.setId(View.generateViewId());
        title.setLabelFor(input.getId());
        input.setSingleLine(true);
        input.setInputType(type);
        input.setHint(hint);
        input.setTextSize(16);
        input.setTextColor(navy);
        input.setHintTextColor(muted);
        input.setMinHeight(dp(48));
        input.setPadding(dp(12), dp(8), dp(12), dp(8));
        input.setBackground(box(Color.rgb(239, 244, 251), 10));
        add(parent, input, 5);
        return input;
    }

    private Button button(LinearLayout parent, String label, int color) {
        Button result = new Button(this);
        result.setAllCaps(false);
        result.setText(label);
        result.setTextColor(Color.WHITE);
        result.setMinHeight(dp(50));
        result.setBackground(box(color, 12));
        add(parent, result, 12);
        return result;
    }

    @Override protected void onDestroy() {
        closed = true;
        worker.shutdownNow();
        super.onDestroy();
    }
}
