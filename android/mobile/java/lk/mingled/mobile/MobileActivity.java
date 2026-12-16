package lk.mingled.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import lk.mingled.attendance.MainActivity;
import org.json.JSONException;
import org.json.JSONObject;

public final class MobileActivity extends Activity {
    private static final int PHOTO = 1, EXPORT = 2, CLOCK = 3;
    private static final String POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        + "img-src 'self' https://res.cloudinary.com data: blob:; connect-src 'self' blob:; "
        + "frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'";
    private WebView web;
    private WebMessagePort port;
    private ValueCallback<Uri[]> photo;
    private byte[] export;
    private int pending;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.WHITE);
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        web = new WebView(this);
        frame.addView(web, -1, -1);
        setContentView(frame);
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new LocalClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (photo != null || !AppOrigin.canRequest(view.getUrl(), "photo")) return false;
                photo = callback;
                Intent select = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*").putExtra(Intent.EXTRA_MIME_TYPES,
                        new String[] { "image/jpeg", "image/png", "image/webp" });
                try { startActivityForResult(select, PHOTO); }
                catch (RuntimeException e) { completePhoto(null); }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        web.loadUrl(AppOrigin.ORIGIN + "/");
    }

    private final class LocalClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !request.isForMainFrame() ||
                AppOrigin.route(request.getUrl().toString(), true, request.getMethod()) != AppOrigin.Route.PAGE;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            AppOrigin.Route route = AppOrigin.route(uri.toString(), request.isForMainFrame(), request.getMethod());
            // Let WebView handle HTTPS, multipart uploads and HTTP-only session cookies.
            if (route == AppOrigin.Route.API || route == AppOrigin.Route.IMAGE) return null;
            if (route == AppOrigin.Route.PAGE || route == AppOrigin.Route.ASSET) {
                String file = route == AppOrigin.Route.PAGE ? "index.html" : uri.getPath().substring(1);
                String type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" :
                    file.endsWith(".png") ? "image/png" : file.endsWith(".svg") ? "image/svg+xml" :
                    file.endsWith(".webmanifest") ? "application/manifest+json" : "text/html";
                try {
                    return new WebResourceResponse(type, type.equals("image/png") ? null : "UTF-8", 200, "OK",
                        Collections.singletonMap("Content-Security-Policy", POLICY), getAssets().open(file));
                } catch (IOException ignored) { /* A missing asset must never fall through to a remote page. */ }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
        }

        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            closePort();
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (port != null || AppOrigin.route(url, true, "GET") != AppOrigin.Route.PAGE) return;
            WebMessagePort[] channel = view.createWebMessageChannel();
            port = channel[0];
            port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort source, WebMessage message) {
                    if (source == port && pending == 0) handleRequest(message.getData());
                }
            });
            view.postWebMessage(new WebMessage("ming-led:mobile", new WebMessagePort[]{ channel[1] }),
                Uri.parse(AppOrigin.ORIGIN));
        }
    }

    private void handleRequest(String data) {
        try {
            JSONObject request = new JSONObject(data);
            String action = request.getString("action");
            if (!AppOrigin.canRequest(web.getUrl(), action)) { respond("error"); return; }
            if ("sync".equals(action)) {
                String code = request.getString("code");
                if (!code.matches("[0-9]{8}-[A-F0-9]{16}")) { respond("error"); return; }
                pending = CLOCK;
                startActivityForResult(new Intent(this, MainActivity.class)
                    .putExtra("syncCode", code).putExtra("server", AppOrigin.API), CLOCK);
                return;
            }
            if ("csv".equals(action)) {
                String name = request.getString("filename");
                if (!name.matches("(sale|restock)-history-[0-9]{4}-[0-9]{2}-[0-9]{2}\\.csv")) {
                    respond("error");
                    return;
                }
                export = ("\uFEFF" + request.getString("csv")).getBytes(StandardCharsets.UTF_8);
                pending = EXPORT;
                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv").putExtra(Intent.EXTRA_TITLE, name), EXPORT);
                return;
            }
            respond("error");
        } catch (JSONException | RuntimeException e) {
            respond("error");
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri file = result == RESULT_OK && data != null ? data.getData() : null;
        if (file != null && !"content".equals(file.getScheme())) file = null;
        if (request == PHOTO) {
            completePhoto(file);
        } else if (request == CLOCK && pending == CLOCK) {
            respond(result == RESULT_OK ? "done" : "cancel");
        } else if (request == EXPORT && pending == EXPORT) {
            if (file == null) { respond("cancel"); return; }
            final Uri destination = file;
            final byte[] bytes = export;
            new Thread(() -> {
                try (OutputStream output = getContentResolver().openOutputStream(destination, "wt")) {
                    if (output == null) throw new IOException();
                    output.write(bytes);
                } catch (IOException | RuntimeException error) {
                    runOnUiThread(() -> respond("error"));
                    return;
                }
                runOnUiThread(() -> respond("done"));
            }).start();
        }
    }

    private void completePhoto(Uri file) {
        if (photo == null) return;
        photo.onReceiveValue(file == null ? null : new Uri[]{ file });
        photo = null;
    }

    private void respond(String message) {
        pending = 0;
        export = null;
        if (port != null) port.postMessage(new WebMessage(message));
    }

    private void closePort() {
        if (port != null) port.close();
        port = null;
    }

    private void back() {
        web.evaluateJavascript("Boolean(window.mingBack && window.mingBack())", handled -> {
            if (isDestroyed() || "true".equals(handled)) return;
            if (web.canGoBack() && !(AppOrigin.ORIGIN + "/").equals(web.getUrl())) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override public void onBackPressed() { back(); }

    @Override protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override protected void onDestroy() {
        completePhoto(null);
        closePort();
        web.destroy();
        super.onDestroy();
    }
}
