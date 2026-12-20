import { useEffect, useState } from "react";
import { CalendarDays, Clock3, Database, RefreshCw, Users } from "lucide-react";

import { attendanceSyncStatus, getAttendance, syncAttendance } from "../api/userAPI";
import { todayInSriLanka } from "./commonFun/todayInSriLanka";
import NavBar from "./navBar";
import TopBar from "./topBar";

const steps = {
  waiting: "Waiting for the office PC…",
  reading: "Reading all dates from the K1000…",
  saving: "Saving attendance records…",
};

const STATUSES = {
  Working: "bg-emerald-50 text-emerald-800",
  "On break": "bg-amber-50 text-amber-800",
  "Checked out": "bg-blue-50 text-blue-800",
  "No attendance": "bg-slate-100 text-slate-600",
};

const EVENTS = [
  ["checkIn", "Check-in"],
  ["breakOut", "Break-out"],
  ["breakIn", "Break-in"],
  ["checkOut", "Check-out"],
];

function AttendanceStatus({ status }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
        STATUSES[status] || STATUSES["No attendance"]
      }`}
    >
      {status}
    </span>
  );
}

function EmployeeLabel({ row }) {
  const name = row.employeeName || row.deviceName || `Device user ${row.deviceUserId}`;

  return (
    <div className="min-w-0">
      <p className="truncate font-semibold text-[#122738]">{name}</p>
      {row.employeeName ? (
        <p className="truncate text-xs text-slate-500">
          Device ID: {row.deviceUserId}
          {row.department ? ` · ${row.department}` : ""}
        </p>
      ) : (
        <p className="text-xs text-amber-700">
          {row.mappingStatus === "duplicate"
            ? "Device ID is assigned to multiple employees"
            : "No matching employee ID/PIN"}
        </p>
      )}
    </div>
  );
}

function SummaryCard({ label, value, icon, tone }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex items-center justify-between gap-1 sm:gap-3">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <span className={`grid size-8 shrink-0 place-items-center rounded-xl sm:size-10 ${tone}`}>
          {icon}
        </span>
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums text-[#122738]">
        {value ?? "—"}
      </p>
    </article>
  );
}

export default function Attendance() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [date, setDate] = useState(todayInSriLanka);
  const [sync, setSync] = useState({ state: "waiting" });
  const [attempt, setAttempt] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [attendance, setAttendance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Start once on entry or explicit refresh. Browsing dates reads the database
  // without asking the clock to transfer its entire history again.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    async function check(start) {
      try {
        const { data } = await (start ? syncAttendance(signal) : attendanceSyncStatus(signal));
        if (signal.aborted) return;
        if (!data?.state) throw new Error();
        setSync(data);
        if (steps[data.state]) timer = setTimeout(() => check(false), 2000);
        else if (data.state === "complete") setReloadKey(key => key + 1);
      } catch (err) {
        if (!signal.aborted) setSync({ state: "failed", message: err.response?.data?.message ||
          "Could not sync with the attendance server. Check the connection and refresh." });
      }
    }
    check(true);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadAttendance() {
      setLoading(true);
      setError("");

      try {
        const response = await getAttendance(date, signal);
        if (!signal.aborted) setAttendance(response.data);
      } catch (requestError) {
        if (!signal.aborted) {
          setAttendance(null);
          setError(
            requestError?.response?.data?.message ||
              requestError?.message ||
              "Could not load attendance."
          );
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    loadAttendance();
    return () => controller.abort();
  }, [date, reloadKey]);

  const syncing = !!steps[sync.state];
  const selected = attendance?.date === date && attendance.ready;
  const rows = selected ? attendance.rows : [];
  const totals = selected ? attendance.totals : null;
  const dates = attendance?.availableDates ?? [];

  return (
    <div className="relative flex h-dvh min-h-0 overflow-hidden bg-[#f4f8fc] font-sans">
      <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar setSidebarOpen={setSidebarOpen} />
        <main className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-5">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
                  Daily attendance
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Punches from ZKTeco, matched to your employee records.
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">
                    Attendance date
                  </span>
                  <span className="relative block">
                    <CalendarDays
                      size={17}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value || todayInSriLanka())}
                      className="min-h-11 rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSync({ state: "waiting" });
                    setAttempt(key => key + 1);
                    setReloadKey(key => key + 1);
                  }}
                  disabled={syncing}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#122738] to-[#2563eb] px-4 text-sm font-semibold text-white hover:from-[#183a4d] hover:to-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw
                    size={16}
                    aria-hidden="true"
                    className={syncing ? "animate-spin" : ""}
                  />
                  Refresh
                </button>
              </div>
            </header>

            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
              <div className="flex w-full items-start gap-3 sm:min-w-72 sm:flex-1">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700">
                  <Database size={19} aria-hidden="true" />
                </span>
                <div role="status">
                  <p className={`font-semibold ${sync.state === "failed" ? "text-amber-800" : "text-slate-900"}`}>
                    {steps[sync.state] || (sync.state === "complete"
                      ? `K1000 synced · ${sync.punchCount.toLocaleString()} ${sync.punchCount === 1 ? "punch" : "punches"} across ${sync.dateCount} ${sync.dateCount === 1 ? "date" : "dates"}`
                      : sync.message || "Clock sync unavailable")}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {attendance?.syncedAt
                      ? `Saved records · Last updated ${new Date(attendance.syncedAt).toLocaleString()}`
                      : "Opening Attendance imports all dates from the clock."}
                  </p>
                </div>
              </div>
              {dates.length > 0 && (
                <label className="flex w-full flex-wrap items-center justify-between gap-2 text-slate-700 sm:w-auto">
                  Dates with punches
                  <select value={dates.includes(date) ? date : ""} onChange={event => setDate(event.target.value)}
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm">
                    <option value="" disabled>Choose date ({dates.length})</option>
                    {dates.map(day => <option key={day} value={day}>{day}</option>)}
                  </select>
                </label>
              )}
            </section>

            {error && (
              <div
                role="alert"
                className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              >
                <p className="font-semibold">{error}</p>
              </div>
            )}

            <section
              aria-label="Attendance summary"
              className="grid grid-cols-2 gap-3 xl:grid-cols-4"
            >
              <SummaryCard
                label="Present"
                value={loading ? "…" : totals?.present}
                icon={<Users size={19} aria-hidden="true" />}
                tone="bg-emerald-50 text-emerald-700"
              />
              <SummaryCard
                label="On break"
                value={loading ? "…" : totals?.onBreak}
                icon={<Clock3 size={19} aria-hidden="true" />}
                tone="bg-amber-50 text-amber-700"
              />
              <SummaryCard
                label="Checked out"
                value={loading ? "…" : totals?.checkedOut}
                icon={<Clock3 size={19} aria-hidden="true" />}
                tone="bg-blue-50 text-blue-700"
              />
              <SummaryCard
                label="No attendance"
                value={loading ? "…" : totals?.noAttendance}
                icon={<Users size={19} aria-hidden="true" />}
                tone="bg-slate-100 text-slate-700"
              />
            </section>

            {totals && (
              <p className="text-xs text-slate-500">
                {totals.deviceUsers} employee and device records · {totals.unmatched} not linked to
                an employee · Times use {attendance.timeZone}.
              </p>
            )}

            <section
              aria-label="Daily attendance records"
              aria-busy={loading}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              {loading ? (
                <div role="status" className="p-12 text-center text-sm text-slate-600">
                  Loading attendance…
                </div>
              ) : error ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  Attendance data is not available yet.
                </div>
              ) : rows.length === 0 ? (
                <div className="p-10 text-center">
                  <Users className="mx-auto mb-3 text-slate-400" size={26} aria-hidden="true" />
                  <p className="font-semibold text-[#122738]">
                    {syncing ? "Loading attendance from the clock…" : "No saved attendance for this date"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[980px] text-left text-sm">
                      <caption className="sr-only">
                        ZKTeco users and their daily attendance punches
                      </caption>
                      <thead className="bg-slate-50 text-xs text-slate-600">
                        <tr>
                          <th scope="col" className="px-4 py-3 font-semibold">Employee</th>
                          {EVENTS.map(([, label]) => (
                            <th key={label} scope="col" className="px-4 py-3 font-semibold">
                              {label}
                            </th>
                          ))}
                          <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                          <th scope="col" className="px-4 py-3 font-semibold">Extra punches</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.map((row) => (
                          <tr key={row.deviceUserId} className="hover:bg-slate-50">
                            <td className="max-w-64 px-4 py-3">
                              <EmployeeLabel row={row} />
                            </td>
                            {EVENTS.map(([field]) => (
                              <td
                                key={field}
                                className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700"
                              >
                                {row[field] || "—"}
                              </td>
                            ))}
                            <td className="px-4 py-3">
                              <AttendanceStatus status={row.status} />
                            </td>
                            <td className="px-4 py-3 tabular-nums text-slate-600">
                              {row.extraPunches
                                ? `${row.extraPunches} · ${row.extraPunchTimes.join(", ")}`
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <ul className="divide-y divide-slate-200 md:hidden">
                    {rows.map((row) => (
                      <li key={row.deviceUserId} className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <EmployeeLabel row={row} />
                          <AttendanceStatus status={row.status} />
                        </div>
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                          {EVENTS.map(([field, label]) => (
                            <div key={field}>
                              <dt className="text-xs text-slate-500">{label}</dt>
                              <dd className="mt-0.5 tabular-nums text-slate-800">
                                {row[field] || "—"}
                              </dd>
                            </div>
                          ))}
                          {row.extraPunches > 0 && (
                            <div>
                              <dt className="text-xs text-slate-500">Extra punches</dt>
                              <dd className="mt-0.5 tabular-nums text-slate-800">
                                {row.extraPunches} · {row.extraPunchTimes.join(", ")}
                              </dd>
                            </div>
                          )}
                        </dl>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
