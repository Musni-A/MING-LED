import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  UserMinus,
  X,
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";

import { deactivateUser, getAllUsers, updateUser } from "../../api/userAPI";
import { useLoaderData, useNavigate, useSearchParams } from "react-router-dom";
import { DEPARTMENTS, DEPARTMENT_ROLES, homeForRole, saveAccount } from "../commonFun/account";
import RegisterPage from "./registerUserPage";

const PAGE_SIZE = 6;

const ROLE_LABELS = {
  "Assist-Accountant": "Assistant accountant",
  "Operation-Manager": "Operations manager",
  "Componant Parts Store keeper": "Component parts storekeeper",
  "Finishing Goods Store keeper": "Finished goods storekeeper",
  "Component-parts-SK": "Component parts storekeeper",
  "Finishing-goods-SK": "Finished goods storekeeper",
  "Factory-Staff": "Factory staff",
  "Warranty Incharge": "Warranty in-charge",
  Assemler: "Assembler",
  "Sales man": "Salesperson",
};

const DEPT_COLORS = {
  admin: "bg-blue-50 text-blue-800",
  sales: "bg-rose-50 text-rose-800",
  factory: "bg-teal-50 text-teal-800",
  it: "bg-indigo-50 text-indigo-800",
  engineering: "bg-blue-50 text-blue-800",
  finance: "bg-amber-50 text-amber-800",
};

const SORT_COLUMNS = [
  ["name", "Employee"],
  ["department", "Department"],
  ["jobRole", "Job role"],
];

const collator = new Intl.Collator("en", {
  sensitivity: "base",
  numeric: true,
});

const fieldClass =
  "w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 " +
  "text-sm text-slate-900 placeholder:text-slate-400 outline-none " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const buttonClass =
  "employee-button inline-flex min-h-11 items-center justify-center gap-2 " +
  "rounded-xl px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-blue-600 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const primary =
  `${buttonClass} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white ` +
  "hover:from-[#183a4d] hover:to-[#1d4ed8]";
const secondary = `${buttonClass} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const danger = `${buttonClass} bg-rose-700 text-white hover:bg-rose-800`;

const iconButton =
  "employee-button inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl " +
  "text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40";

const styles = `
  @keyframes ming-employees-rise {
    from { opacity: 0; transform: translateY(8px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @keyframes ming-employees-fade {
    from { opacity: 0; }
    to   { opacity: 1; }
  }

  @keyframes ming-employees-dialog {
    from { opacity: 0; transform: translateY(12px) scale(.99); }
    to   { opacity: 1; transform: translateY(0) scale(1); }
  }

  @keyframes ming-employees-backdrop {
    from { background-color: rgb(2 6 23 / 0%); }
    to   { background-color: rgb(2 6 23 / 60%); }
  }

  .ming-employees dialog::backdrop {
    background-color: rgb(2 6 23 / 60%);
  }

  @media (prefers-reduced-motion: no-preference) {
    .ming-employees .employee-row {
      animation: ming-employees-fade 200ms ease-out backwards;
      animation-delay: var(--enter-delay, 0ms);
    }

    .ming-employees .employee-card {
      animation: ming-employees-rise 220ms cubic-bezier(.2,.75,.25,1) backwards;
      animation-delay: var(--enter-delay, 0ms);
    }

    .ming-employees dialog[open] {
      animation: ming-employees-dialog 220ms cubic-bezier(.2,.8,.25,1);
    }

    .ming-employees dialog[open]::backdrop {
      animation: ming-employees-backdrop 180ms ease-out;
    }

    .ming-employees .employee-button {
      transition: transform 130ms ease-out, background-color 150ms ease-out,
                  color 150ms ease-out, border-color 150ms ease-out;
    }

    .ming-employees .employee-button:enabled:active {
      transform: scale(.97);
    }
  }

  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .ming-employees .employee-header-action:enabled:hover:not(:active) {
      transform: translateY(-2px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ming-employees .animate-spin { animation: none; }
  }
`;

function normalize(value) {
  return String(value ?? "").trim().toLowerCase();
}

function roleLabel(value) {
  return ROLE_LABELS[value] || value || "—";
}

function initials(name) {
  return (
    String(name ?? "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "?"
  );
}

function EmployeeName({ user }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#122738] text-sm font-semibold text-white"
      >
        {initials(user.name)}
      </span>
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold text-[#122738]">
          {user.name || "Unnamed employee"}
        </p>
        {user.username && (
          <p className="break-all text-xs text-slate-500">@{user.username}</p>
        )}
      </div>
    </div>
  );
}

function DepartmentBadge({ value }) {
  const color =
    DEPT_COLORS[normalize(value)] || "bg-slate-100 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>
      {value || "Unassigned"}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </span>
      {children}
    </label>
  );
}

function Dialog({ title, onClose, busy = false, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    const previousOverflow = document.body.style.overflow;

    dialog.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1.5rem)]
        max-w-lg overflow-y-auto overscroll-contain rounded-2xl border-0
        bg-white p-0 text-slate-900 shadow-2xl"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <h2 className="text-lg font-semibold text-[#122738]">{title}</h2>
        <button
          type="button"
          aria-label="Close dialog"
          className={iconButton}
          onClick={onClose}
          disabled={busy}
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export default function UserList() {
  const account = useLoaderData();
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [sort, setSort] = useState({ field: "", direction: "asc" });
  const [page, setPage] = useState(1);

  const [params] = useSearchParams();
  const [showForm, setShowForm] = useState(() => params.get("register") === "1");
  const [editUser, setEditUser] = useState(null);
  const [deactivationTarget, setDeactivationTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const saving = useRef(false);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setLoadError("");

      try {
        const response = await getAllUsers();
        if (active) setUsers(response.data);
      } catch (error) {
        if (active) {
          setLoadError(
            error?.response?.data?.message ||
              error?.message ||
              "Could not load employees."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const departmentTabs = useMemo(() => {
    const groups = new Map(
      DEPARTMENTS.map((name) => [
        normalize(name),
        { name, count: 0 },
      ])
    );

    for (const user of users) {
      const name = String(user.department ?? "").trim();
      if (!name) continue;

      const key = normalize(name);
      const group = groups.get(key) || { name, count: 0 };
      group.count += 1;
      groups.set(key, group);
    }

    return [
      { key: "", name: "All", count: users.length },
      ...Array.from(groups, ([key, group]) => ({ key, ...group })),
    ];
  }, [users]);

  const filtered = useMemo(() => {
    const query = normalize(search);

    const matches = users.filter((user) => {
      if (department && normalize(user.department) !== department) return false;
      if (!query) return true;

      return [
        user.name,
        user.username,
        user.department,
        user.jobRole,
        roleLabel(user.jobRole),
        user.phoneNumber,
        user.address,
      ].some((value) => normalize(value).includes(query));
    });

    if (sort.field) {
      matches.sort((a, b) => {
        const first =
          sort.field === "jobRole" ? roleLabel(a.jobRole) : a[sort.field];
        const second =
          sort.field === "jobRole" ? roleLabel(b.jobRole) : b[sort.field];

        const result = collator.compare(String(first ?? ""), String(second ?? ""));
        return sort.direction === "asc" ? result : -result;
      });
    }

    return matches;
  }, [users, search, department, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const rows = filtered.slice(start, start + PAGE_SIZE);

  function changeSort(field) {
    setSort((previous) => ({
      field,
      direction:
        previous.field === field && previous.direction === "asc" ? "desc" : "asc",
    }));
    setPage(1);
  }

  function resetFilters() {
    setSearch("");
    setDepartment("");
    setPage(1);
  }

  function closeEmployeeDialog() {
    if (saving.current) return;
    setEditUser(null);
    setDeactivationTarget(null);
    setFormError("");
  }

  function updateField(key, value) {
    setEditUser((previous) => ({
      ...previous, [key]: value,
      ...(key === "department" ? { jobRole: DEPARTMENT_ROLES[value]?.[0] || "" } : {}),
    }));
  }

  async function saveChanges(event) {
    event.preventDefault();
    if (saving.current || !editUser) return;

    const name = String(editUser.name ?? "").trim();
    const phone = String(editUser.phoneNumber ?? "").trim();
    const age = String(editUser.age ?? "").trim();

    if (!name) {
      setFormError("Enter the employee’s full name.");
      return;
    }
    if (phone && !/^\d{10}$/.test(phone)) {
      setFormError("Enter a 10-digit phone number, including the leading zero.");
      return;
    }
    if (age && (!Number.isInteger(Number(age)) || Number(age) < 16 || Number(age) > 100)) {
      setFormError("Age must be a whole number between 16 and 100.");
      return;
    }

    saving.current = true;
    setBusy(true);
    setFormError("");

    try {
      const details = {
        name,
        ...(editUser.username?.trim() ? { username: editUser.username.trim() } : {}),
        phoneNumber: phone,
        deviceUserId: String(editUser.deviceUserId ?? "").trim(),
        age: age === "" ? "" : Number(age),
        department: editUser.department,
        jobRole: editUser.jobRole,
        address: editUser.address ?? "",
      };

      const { data: updated } = await updateUser(editUser._id, details, "updateDetails");
      setEditUser(null);
      if (updated._id === account._id) {
        saveAccount(updated);
        if (updated.jobRole !== account.jobRole) {
          navigate(homeForRole(updated.jobRole), { replace: true });
          return;
        }
      }
      toast.success(`${name} updated.`);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setFormError(
        error?.response?.data?.message || error?.message || "Could not update employee."
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function confirmDeactivation() {
    if (saving.current || !deactivationTarget) return;

    saving.current = true;
    setBusy(true);
    setFormError("");

    try {
      await deactivateUser(deactivationTarget._id);
      setUsers((previous) =>
        previous.filter((user) => user._id !== deactivationTarget._id)
      );
      setDeactivationTarget(null);
      toast.success(`${deactivationTarget.name} deactivated.`);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setFormError(
        error?.response?.data?.message || error?.message || "Could not deactivate employee."
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function employeeActions(user) {
    return (
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          className={`${iconButton} hover:text-blue-800`}
          title="Edit employee"
          aria-label={`Edit ${user.name}`}
          onClick={() => {
            setFormError("");
            setEditUser({ ...user });
          }}
        >
          <Pencil size={16} aria-hidden="true" />
        </button>

        {user._id === account._id ? (
          <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">
            You
          </span>
        ) : (
          <button
            type="button"
            className={`${iconButton} hover:bg-rose-50 hover:text-rose-700`}
            title="Deactivate employee"
            aria-label={`Deactivate ${user.name}`}
            onClick={() => {
              setFormError("");
              setDeactivationTarget(user);
            }}
          >
            <UserMinus size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <main className="ming-employees min-h-full min-w-0 bg-[#f4f8fc] p-3 text-slate-900 sm:p-5 lg:p-8">
      <style>{styles}</style>
      <Toaster position="top-right" />

      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
              Employee directory
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {!loading && !loadError
                ? `${users.length} active ${users.length === 1 ? "employee" : "employees"}`
                : "Manage employee details and access."}
            </p>
          </div>

          <button type="button" className={`${primary} employee-header-action`} onClick={() => setShowForm(true)}>
            <Plus size={17} aria-hidden="true" />
            Add employee
          </button>
        </header>

        <section
          aria-label="Employee directory"
          aria-busy={loading}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
        >
          <div className="space-y-4 border-b border-slate-200 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1">
                <label htmlFor="employee-search" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Search employees
                </label>
                <div className="relative">
                  <Search
                    size={17}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="employee-search"
                    type="search"
                    className={`${fieldClass} pl-10`}
                    placeholder="Name, phone, department, or role"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              </div>

              <label className="w-full md:hidden">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">Sort by</span>
                <select
                  className={fieldClass}
                  value={sort.field ? `${sort.field}:${sort.direction}` : ""}
                  onChange={(event) => {
                    const [field, direction = "asc"] = event.target.value.split(":");
                    setSort({ field, direction });
                    setPage(1);
                  }}
                >
                  <option value="">Default order</option>
                  {SORT_COLUMNS.flatMap(([key, label]) =>
                    ["asc", "desc"].map((direction) => (
                      <option key={`${key}:${direction}`} value={`${key}:${direction}`}>
                        {label} · {direction === "asc" ? "A–Z" : "Z–A"}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            <div role="group" aria-label="Filter by department" className="flex flex-wrap gap-2">
              {departmentTabs.map((tab) => {
                const active = department === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setDepartment(tab.key);
                      setPage(1);
                    }}
                    className={`employee-button inline-flex min-h-10 items-center gap-2 rounded-full
                      border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? "border-blue-700 bg-gradient-to-r from-[#122738] to-[#2563eb] text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                  >
                    {tab.name}
                    <span className={`rounded-full px-1.5 py-0.5 tabular-nums ${active ? "bg-white/15" : "bg-slate-100"}`}>
                      {loading ? "…" : tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600">
              <LoaderCircle size={19} className="animate-spin" aria-hidden="true" />
              Loading employees…
            </div>
          ) : loadError ? (
            <div role="alert" className="space-y-3 p-8 text-center">
              <p className="text-sm text-rose-700">{loadError}</p>
              <button className={secondary} onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <Search className="mx-auto mb-3 text-slate-400" size={26} aria-hidden="true" />
              <p className="font-semibold text-[#122738]">No employees found</p>
              {(search || department) && (
                <button className="mt-2 text-sm font-semibold text-blue-700 underline" onClick={resetFilters}>
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[740px] text-left text-sm">
                  <caption className="sr-only">Employees matching the current filters</caption>
                  <thead className="bg-slate-50 text-xs text-slate-600">
                    <tr>
                      {SORT_COLUMNS.map(([key, label]) => {
                        const active = sort.field === key;
                        const Icon = !active
                          ? ArrowUpDown
                          : sort.direction === "asc" ? ArrowUp : ArrowDown;

                        return (
                          <th
                            key={key}
                            scope="col"
                            aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
                            className="px-4 py-2"
                          >
                            <button
                              type="button"
                              className="inline-flex min-h-9 items-center gap-1.5 rounded font-semibold"
                              onClick={() => changeSort(key)}
                            >
                              {label}
                              <Icon size={14} aria-hidden="true" />
                            </button>
                          </th>
                        );
                      })}
                      {["Phone", "Address", "Actions"].map((label) => (
                        <th key={label} scope="col" className="px-4 py-3 font-semibold">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {rows.map((user, index) => (
                      <tr
                        key={user._id}
                        style={{ "--enter-delay": `${index * 20}ms` }}
                        className="employee-row hover:bg-slate-50"
                      >{
                        user.imageUrl ? (
                          <td className="px-4 py-3 flex items-center gap-2 font-medium">
                            <img src={user.imageUrl} alt="Profile" className="h-9 w-9 rounded-full object-cover" />
                            {user.name || "Unnamed employee"}
                          </td>
                        ) : (
                          <td className="px-4 py-3 flex items-center gap-2 font-medium">
                            <span
                              aria-hidden="true"
                              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#122738] text-sm font-semibold text-white"
                            >
                              {initials(user.name)}
                            </span>
                            {user.name || "Unnamed employee"}
                          </td>
                        )
                      }
                        <td className="px-4 py-3"><DepartmentBadge value={user.department} /></td>
                        <td className="px-4 py-3 text-slate-700">{roleLabel(user.jobRole)}</td>
                        <td className="whitespace-nowrap px-4 py-3 tabular-nums">{user.phoneNumber || "—"}</td>
                        <td className="max-w-56 break-words px-4 py-3 text-slate-600">{user.address || "—"}</td>
                        <td className="px-3 py-2">{employeeActions(user)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="divide-y divide-slate-200 md:hidden">
                {rows.map((user, index) => (
                  <li
                    key={user._id}
                    style={{ "--enter-delay": `${index * 30}ms` }}
                    className="employee-card space-y-3 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <EmployeeName user={user} />
                      {employeeActions(user)}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                      <DepartmentBadge value={user.department} />
                      <span>{roleLabel(user.jobRole)}</span>
                    </div>

                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                      <dt className="text-slate-500">Phone</dt>
                      <dd className="tabular-nums">{user.phoneNumber || "—"}</dd>
                      <dt className="text-slate-500">Address</dt>
                      <dd className="break-words">{user.address || "—"}</dd>
                    </dl>
                  </li>
                ))}
              </ul>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-2">
                <p className="text-xs text-slate-600">
                  {start + 1}–{start + rows.length} of {filtered.length} employees
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous page"
                    className={iconButton}
                    disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <span className="text-xs text-slate-600">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    aria-label="Next page"
                    className={iconButton}
                    disabled={currentPage === totalPages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      </div>

      {/* Reuse your existing registration form. */}
      {showForm && (
        <Dialog title="Add employee" onClose={() => setShowForm(false)}>
          <RegisterPage
            setShowForm={setShowForm}
            setUsers={setUsers}
            setLoading={setLoading}
          />
        </Dialog>
      )}

      {editUser && (
        <Dialog title="Edit employee" onClose={closeEmployeeDialog} busy={busy}>
          <form onSubmit={saveChanges}>
            <fieldset disabled={busy} className="space-y-4 p-5">
              <Field label="Full name">
                <input
                  required
                  className={fieldClass}
                  value={editUser.name ?? ""}
                  onChange={(event) => updateField("name", event.target.value)}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="New username (unverified accounts only)">
                  <input
                    className={fieldClass}
                    placeholder="Leave blank to keep current username"
                    value={editUser.username ?? ""}
                    onChange={(event) => updateField("username", event.target.value)}
                  />
                </Field>
                <Field label="Age">
                  <input
                    type="number"
                    min="16"
                    max="100"
                    step="1"
                    className={fieldClass}
                    value={editUser.age ?? ""}
                    onChange={(event) => updateField("age", event.target.value)}
                  />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Phone number">
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    title="Enter exactly 10 digits"
                    placeholder="0771234567"
                    className={fieldClass}
                    value={editUser.phoneNumber ?? ""}
                    onChange={(event) => updateField("phoneNumber", event.target.value)}
                  />
                </Field>

                <Field label="ZKTeco user ID/PIN">
                  <input
                    className={fieldClass}
                    maxLength={32}
                    value={editUser.deviceUserId ?? ""}
                    onChange={(event) => updateField("deviceUserId", event.target.value)}
                  />
                </Field>

                <Field label="Department">
                  <select
                    required
                    className={fieldClass}
                    value={editUser.department ?? ""}
                    onChange={(event) => updateField("department", event.target.value)}
                  >
                    <option value="">Select department</option>
                    {[...new Set([...DEPARTMENTS, editUser.department].filter(Boolean))].map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <Field label="Job role">
                <select
                  required
                  className={fieldClass}
                  value={editUser.jobRole ?? ""}
                  onChange={(event) => updateField("jobRole", event.target.value)}
                >
                  <option value="">Select job role</option>
                  {[...new Set([...(DEPARTMENT_ROLES[editUser.department] || []), editUser.jobRole].filter(Boolean))].map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
                </select>
              </Field>

              {editUser._id === account._id && editUser.jobRole !== "Admin" && (
                <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                  Saving this role will remove your admin access. Another admin must remain active.
                </p>
              )}

              <Field label="Address">
                <textarea
                  rows={2}
                  className={fieldClass}
                  value={editUser.address ?? ""}
                  onChange={(event) => updateField("address", event.target.value)}
                />
              </Field>

              {formError && (
                <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" className={secondary} onClick={closeEmployeeDialog}>
                  Cancel
                </button>
                <button type="submit" className={primary}>
                  {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
                  {busy ? "Saving…" : "Save changes"}
                </button>
              </div>
            </fieldset>
          </form>
        </Dialog>
      )}

      {deactivationTarget && (
        <Dialog title="Deactivate employee?" onClose={closeEmployeeDialog} busy={busy}>
          <div className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-700">
                <AlertTriangle size={20} aria-hidden="true" />
              </span>
              <div className="text-sm leading-6 text-slate-700">
                <p><strong>{deactivationTarget.name}</strong> will lose access on all devices.</p>
                <p className="mt-2">Their account will leave the active directory. Attendance and transaction history will stay available.</p>
              </div>
            </div>

            {formError && (
              <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={secondary} disabled={busy} onClick={closeEmployeeDialog}>
                Cancel
              </button>
              <button type="button" className={danger} disabled={busy} onClick={confirmDeactivation}>
                {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
                {busy ? "Deactivating…" : "Deactivate employee"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </main>
  );
}
