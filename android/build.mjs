import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(dirname(fileURLToPath(import.meta.url)));
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || "";
const tools = process.env.ANDROID_BUILD_TOOLS || join(sdk, "build-tools", "36.0.0");
const platform = process.env.ANDROID_JAR || join(sdk, "platforms", "android-36", "android.jar");
const suffix = process.platform === "win32" ? ".exe" : "";
const home = process.env.JAVA_HOME;
const jdk = !home ? "" : existsSync(join(home, "javac" + suffix)) ? home : join(home, "bin");
const run = (program, ...args) => execFileSync(program + suffix, args, { stdio: "inherit", windowsHide: true });
const java = (jar, ...args) => run(join(jdk, "java"), "-jar", join(tools, "lib", jar + ".jar"), ...args);
const src = "app/src/main";
const packageDir = src + "/java/lk/mingled/attendance";
const mobile = process.argv.includes("--mobile");
const app = mobile ? "mobile" : src;
const work = "build/" + Date.now();
const apk = mobile ? "build/MING-LED.apk" : "build/MING-Attendance.apk";
const key = "build/debug.keystore";
mkdirSync(work + "/classes", { recursive: true });
const packages = [packageDir];
function bundleClient(mode, output) {
    const outDir = join(process.cwd(), work, output);
    execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--mode", mode, "--outDir", outDir],
        { cwd: "../client", env: { ...process.env, VITE_API_URL: "/api" }, stdio: "inherit", windowsHide: true });
}
if (mobile) {
    bundleClient("android", "assets");
    packages.push("mobile/java/lk/mingled/mobile");
}
run(join(tools, "aapt2"), "compile", "--dir", app + "/res", "-o", work + "/resources.zip");
run(join(tools, "aapt2"), "link", "-I", platform, "--manifest", app + "/AndroidManifest.xml",
    "-o", work + "/base.apk", work + "/resources.zip");
run(join(jdk, "javac"), "-encoding", "UTF-8", "--release", "8", "-cp", platform, "-d", work + "/classes",
    ...packages.flatMap(dir => readdirSync(dir).filter(f => f.endsWith(".java")).map(f => join(dir, f))));
run(join(jdk, "jar"), "cf", work + "/classes.jar", "-C", work + "/classes", ".");
run(join(jdk, "java"), "-cp", join(tools, "lib", "d8.jar"), "com.android.tools.r8.D8",
    "--min-api", "26", "--lib", platform, "--output", work, work + "/classes.jar");
// On Windows aapt2 can put backslashes in nested asset names. The JDK
// archiver writes portable '/' paths that Android's AssetManager can open.
run(join(jdk, "jar"), "uf", work + "/base.apk", "-C", work, "classes.dex",
    ...(mobile ? ["-C", work, "assets"] : []));
run(join(tools, "zipalign"), "-f", "4", work + "/base.apk", work + "/aligned.apk");
if (!existsSync(key)) {
    run(join(jdk, "keytool"), "-genkeypair", "-keystore", key, "-storepass", "android", "-keypass", "android",
        "-alias", "androiddebugkey", "-keyalg", "RSA", "-keysize", "2048", "-validity", "3650",
        "-dname", "CN=Android Debug,O=MING LED,C=LK");
}
java("apksigner", "sign", "--ks", key, "--ks-pass", "pass:android", "--out", apk, work + "/aligned.apk");
java("apksigner", "verify", "--verbose", apk);
if (mobile) {
    run(join(jdk, "javac"), "-encoding", "UTF-8", "-cp", work + "/classes", "-d", work + "/tests", "test/MobilePackageTest.java");
    const cp = [work + "/classes", work + "/tests"].join(process.platform === "win32" ? ";" : ":");
    run(join(jdk, "java"), "-cp", cp, "lk.mingled.mobile.MobilePackageTest", apk, work + "/assets");
    bundleClient("production", "web");
    run(join(jdk, "jar"), "cMf", "build/MING-LED-web.zip", "-C", work + "/web", ".",
        "-C", "../client", "vercel.json", "-C", "../client", "netlify.toml");
    console.log("Created build/MING-LED-web.zip");
}
console.log("Created " + apk);
