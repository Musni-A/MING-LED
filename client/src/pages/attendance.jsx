import { useEffect, useState } from "react";
import { CalendarDays, Clock3, RefreshCw, Users } from "lucide-react";

import { getAttendance } from "../api/userAPI";
import AndroidSync from "./componants/androidSync";
import NavBar from "./navBar";
import TopBar from "./topBar";

function getToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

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
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}>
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
  const [date, setDate] = useState(getToday);
  const [reloadKey, setReloadKey] = useState(0);
  const [attendance, setAttendance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAttendance() {
      setLoading(true);
      setError("");

      try {
        const response = await getAttendance(date);
        if (active) setAttendance(response.data);
      } catch (requestError) {
        if (active) {
          setAttendance(null);
          setError(
            requestError?.response?.data?.message ||
              requestError?.message ||
              "Could not load attendance."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadAttendance();
    return () => {
      active = false;
    };
  }, [date, reloadKey]);

  const rows = attendance?.rows ?? [];
  const totals = attendance?.totals;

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
                      onChange={(event) => setDate(event.target.value || getToday())}
                      className="min-h-11 rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setReloadKey((key) => key + 1)}
                  disabled={loading}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#122738] to-[#2563eb] px-4 text-sm font-semibold text-white hover:from-[#183a4d] hover:to-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw
                    size={16}
                    aria-hidden="true"
                    className={loading ? "animate-spin" : ""}
                  />
                  Refresh
                </button>
              </div>
            </header>

            <AndroidSync key={date} date={date} onUploaded={() => setReloadKey((key) => key + 1)} />

            {attendance && !loading && (
              <p role="status" className="text-sm text-slate-600">
                {attendance.source === "android" ? "Synced from Android" :
                  attendance.source === "saved" ? "Showing saved records. The live clock is unavailable" :
                  "Read from the clock"}
                {attendance.syncedAt && ` · ${new Date(attendance.syncedAt).toLocaleString()}`}
              </p>
            )}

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
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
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

            {attendance && (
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
                    No users are registered on the ZKTeco device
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
