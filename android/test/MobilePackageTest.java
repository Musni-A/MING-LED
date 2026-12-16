package lk.mingled.mobile;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class MobilePackageTest {
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    public static void main(String[] args) throws Exception {
        String root = AppOrigin.ORIGIN;
        check(AppOrigin.API.equals("https://ming-led-server.onrender.com/api"), "Wrong API origin");
        check(AppOrigin.route(root + "/inventory", true, "GET") == AppOrigin.Route.PAGE, "Route reload");
        check(AppOrigin.route(root + "/api/me", false, "GET") == AppOrigin.Route.API, "Session");
        check(AppOrigin.route(root + "/api/login", false, "POST") == AppOrigin.Route.API, "Login");
        check(AppOrigin.route(root + "/api/me", true, "GET") == AppOrigin.Route.BLOCK, "API navigation");
        check(AppOrigin.route("https://example.com/", true, "GET") == AppOrigin.Route.BLOCK, "External page");
        check(AppOrigin.canRequest(root + "/attendance", "sync"), "Clock");
        check(!AppOrigin.canRequest(root + "/inventory", "sync"), "Clock page");
        check(AppOrigin.canRequest(root + "/finishedGoods", "csv"), "Export");
        check(AppOrigin.canRequest(root + "/profile", "photo"), "Photo");
        Path assets = new File(args[1]).toPath();
        try (ZipFile apk = new ZipFile(args[0])) {
            for (String entry : new String[]{"classes.dex", "AndroidManifest.xml", "assets/index.html"}) {
                check(apk.getEntry(entry) != null, "Missing " + entry);
            }
            try (java.util.stream.Stream<Path> files = Files.walk(assets.resolve("assets"))) {
                files.filter(Files::isRegularFile).forEach(path -> {
                    String url = "/assets/" + path.getFileName();
                    ZipEntry entry = apk.getEntry("assets" + url);
                    check(entry != null && entry.getSize() == path.toFile().length(), "Missing or incomplete " + url);
                    check(AppOrigin.route(root + url, false, "GET") == AppOrigin.Route.ASSET, "Blocked " + url);
                });
            }
        }
        System.out.println("Mobile APK assets, API routing and native actions verified.");
    }
}
