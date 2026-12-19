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
const work = "build/" + Date.now();
const apk = "build/MING-Attendance.apk";
const key = "build/debug.keystore";
mkdirSync(work + "/classes", { recursive: true });
run(join(tools, "aapt2"), "compile", "--dir", src + "/res", "-o", work + "/resources.zip");
run(join(tools, "aapt2"), "link", "-I", platform, "--manifest", src + "/AndroidManifest.xml",
    "-o", work + "/base.apk", work + "/resources.zip");
run(join(jdk, "javac"), "-encoding", "UTF-8", "--release", "8", "-cp", platform, "-d", work + "/classes",
    ...readdirSync(packageDir).filter(f => f.endsWith(".java")).map(f => join(packageDir, f)));
run(join(jdk, "jar"), "cf", work + "/classes.jar", "-C", work + "/classes", ".");
run(join(jdk, "java"), "-cp", join(tools, "lib", "d8.jar"), "com.android.tools.r8.D8",
    "--min-api", "26", "--lib", platform, "--output", work, work + "/classes.jar");
run(join(jdk, "jar"), "uf", work + "/base.apk", "-C", work, "classes.dex");
run(join(tools, "zipalign"), "-f", "4", work + "/base.apk", work + "/aligned.apk");
if (!existsSync(key)) {
    run(join(jdk, "keytool"), "-genkeypair", "-keystore", key, "-storepass", "android", "-keypass", "android",
        "-alias", "androiddebugkey", "-keyalg", "RSA", "-keysize", "2048", "-validity", "3650",
        "-dname", "CN=Android Debug,O=MING LED,C=LK");
}
java("apksigner", "sign", "--ks", key, "--ks-pass", "pass:android", "--out", apk, work + "/aligned.apk");
java("apksigner", "verify", "--verbose", apk);
console.log("Created " + apk);
