package lk.mingled.mobile;

import java.net.URI;

/** Only the bundled document and static assets may run code in the app. */
final class AppOrigin {
    static final String ORIGIN = "https://ming-led-server.onrender.com";
    static final String API = ORIGIN + "/api";
    enum Route { PAGE, ASSET, API, IMAGE, BLOCK }

    static Route route(String url, boolean mainFrame, String method) {
        if (url == null || !url.startsWith("https://")) return Route.BLOCK;
        try {
            URI uri = URI.create(url);
            String path = uri.getRawPath();
            if (path == null || !path.startsWith("/") || !path.equals(uri.normalize().getRawPath())) return Route.BLOCK;
            boolean get = "GET".equals(method);
            if ("res.cloudinary.com".equals(uri.getRawAuthority()) && get && !mainFrame) return Route.IMAGE;
            if (!ORIGIN.equals("https://" + uri.getRawAuthority())) return Route.BLOCK;
            if (path.startsWith("/api/")) return mainFrame ? Route.BLOCK : Route.API;
            if (!get) return Route.BLOCK;
            if (mainFrame) return Route.PAGE;
            if (path.matches("/assets/[A-Za-z0-9_-][A-Za-z0-9._-]*\\.(js|css)") ||
                path.matches("/(ming\\.svg|ming-[0-9]+\\.png|manifest\\.webmanifest)")) return Route.ASSET;
        } catch (IllegalArgumentException ignored) {
            return Route.BLOCK;
        }
        return Route.BLOCK;
    }

    static boolean canRequest(String url, String action) {
        if (route(url, true, "GET") != Route.PAGE) return false;
        String path = URI.create(url).getPath();
        return ("sync".equals(action) && "/attendance".equals(path))
            || ("csv".equals(action) && "/finishedGoods".equals(path))
            || ("photo".equals(action) && "/profile".equals(path));
    }
}
