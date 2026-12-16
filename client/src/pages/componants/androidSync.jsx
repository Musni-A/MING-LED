import { useState } from "react";
import { Smartphone } from "lucide-react";
import { API, createAttendanceSyncCode } from "../../api/userAPI";
import { androidAction, androidApp } from "../../mobile";

export default function AndroidSync({ date, onUploaded }) {
  const [grant, setGrant] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const api = new URL(API.defaults.baseURL, window.location.origin).href.replace(/\/$/, "");

  async function createCode() {
    setPending(true);
    setError("");
    setCopied(false);
    try {
      const { data } = await createAttendanceSyncCode(date);
      if (androidApp) {
        const uploaded = await androidAction("sync", { code: data.code });
        if (uploaded) onUploaded();
      } else {
        setGrant(data);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Could not start attendance sync. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(grant.code);
      setCopied(true);
      setError("");
    } catch {
      setError("Select the code and copy it manually.");
    }
  }

  return (
    <section className="rounded-2xl border border-blue-100 bg-white p-4 text-sm text-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-[#122738]">
            <Smartphone size={18} aria-hidden="true" /> {androidApp ? "Sync with K1000" : "Sync from Android"}
          </h2>
          <p className="mt-1">{androidApp
            ? "Connect to the clock’s Wi-Fi, then review the punches for the selected date before uploading."
            : "Use the MING Attendance app on the same Wi-Fi as your K1000."}</p>
        </div>
        <button type="button" disabled={!date || pending} onClick={createCode}
          className="min-h-11 rounded-xl bg-blue-700 px-4 font-semibold text-white disabled:opacity-50">
          {androidApp ? (pending ? "Sync in progress…" : "Read from clock")
            : pending ? "Creating…" : grant ? "Create new code" : "Create sync code"}
        </button>
      </div>
      {grant && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <p>Enter this code in the Android app for <strong>{grant.date}</strong>. Keep it private.
            It works once and expires at {new Date(grant.expiresAt).toLocaleTimeString()}.</p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="select-all break-all rounded-lg bg-slate-100 p-2 font-semibold tracking-wide">{grant.code}</code>
            <button type="button" className="font-semibold text-blue-700 underline" onClick={copyCode}>
              {copied ? "Copied" : "Copy code"}
            </button>
          </div>
          <p className="break-all">Server API <code className="select-all">{api}</code></p>
          {["localhost", "127.0.0.1"].includes(new URL(api).hostname) && (
            <p>On your phone, replace localhost or 127.0.0.1 with the computer’s Wi-Fi IP address.</p>
          )}
          <p>Enter the clock IP and port in the app, sync, then tap Refresh here.</p>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
    </section>
  );
}
