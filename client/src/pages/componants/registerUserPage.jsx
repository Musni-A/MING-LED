import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import toast from "react-hot-toast";

import { createUser } from "../../api/userAPI";
import { fetchUserData } from "../commonFun/fetchData";

const DEPARTMENT_ROLES = {
  Admin: ["Admin"],
  "Store-keeper": ["Component-parts-SK", "Finishing-goods-SK"],
  Factory: ["Factory-Staff"],
};

const DISPLAY_LABELS = {
  "Store-keeper": "Storekeeping",
  "Component-parts-SK": "Component parts storekeeper",
  "Finishing-goods-SK": "Finished goods storekeeper",
  "Factory-Staff": "Factory staff",
};

const EMPTY_FORM = {
  name: "",
  username: "",
  email: "",
  age: "",
  phoneNumber: "",
  deviceUserId: "",
  department: "",
  jobRole: "",
  address: "",
  password: "",
  confirmPassword: "",
};

const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100 " +
  "disabled:cursor-not-allowed disabled:bg-slate-100";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 " +
  "text-sm font-semibold focus-visible:outline focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-blue-600 " +
  "motion-safe:transition motion-safe:active:scale-[0.98] " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonClass} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white hover:from-[#183a4d] hover:to-[#1d4ed8]`;
const secondaryButton = `${buttonClass} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

const motionStyles = `
  @keyframes ming-employee-step-in {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @media (prefers-reduced-motion: no-preference) {
    .ming-register-step {
      animation: ming-employee-step-in 220ms cubic-bezier(.22, 1, .36, 1) both;
    }

    .ming-register-credentials {
      animation: ming-employee-step-in 180ms ease-out both;
    }
  }
`;

function makeCredentials(name) {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "employee";

  const random = crypto.getRandomValues(new Uint8Array(12));
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const password = Array.from(random, (byte) => alphabet[byte & 63]).join("");
  const suffix = Array.from(random.slice(0, 4), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");

  return {
    username: `${base}${suffix}`,
    password,
    confirmPassword: password,
  };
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

export default function RegisterPage({ setShowForm, setLoading, setUsers }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [review, setReview] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submitLock = useRef(false);

  const roles = DEPARTMENT_ROLES[form.department] ?? [];
  const initials = form.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();

  function handleChange(event) {
    const { name, value } = event.target;
    setError("");

    if (name === "name") {
      const credentials = value.trim()
        ? makeCredentials(value)
        : { username: "", password: "", confirmPassword: "" };

      setCopied(false);
      setForm((previous) => ({ ...previous, name: value, ...credentials }));
      return;
    }

    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === "department" ? { jobRole: "" } : {}),
    }));
  }

  function regenerateCredentials() {
    if (!form.name.trim()) return;

    const credentials = makeCredentials(form.name);
    setForm((previous) => ({ ...previous, ...credentials }));
    setCopied(false);
  }

  async function copyCredentials() {
    if (!form.username || !form.password) return;

    const text = `Username: ${form.username}\nPassword: ${form.password}`;

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      toast.error("Clipboard unavailable. Show the password and copy both fields manually.");
    }
  }

  function openReview(event) {
    event.preventDefault();

    if (!form.name.trim()) {
      setError("Enter the employee’s full name.");
      return;
    }

    if (!roles.includes(form.jobRole)) {
      setError("Choose a job role for this department.");
      return;
    }

    setError("");
    setShowPassword(false);
    setReview(true);
  }

  async function confirmRegistration() {
    if (submitLock.current) return;

    submitLock.current = true;
    setSaving(true);
    setError("");

    const employee = {
      ...form,
      name: form.name.trim(),
      address: form.address.trim(),
    };

    try {
      await createUser(employee);
    } catch (err) {
      setError(
        err?.response?.data?.message || err?.message || "Could not register the employee."
      );
      return;
    } finally {
      submitLock.current = false;
      setSaving(false);
    }

    setShowForm(false);
    toast.success(`${employee.name} registered successfully.`);

    try {
      await fetchUserData(setLoading, setUsers, toast);
    } catch {
      toast.error("Employee registered. Refresh the directory to see the new record.");
    }
  }

  const credentialsCard = form.username && (
    <section
      aria-label="Login credentials"
      className="ming-register-credentials rounded-2xl border border-blue-100 bg-blue-50/60 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#122738]">
          <KeyRound size={16} aria-hidden="true" />
          Login credentials
        </h3>

        {!review && (
          <button
            type="button"
            onClick={regenerateCredentials}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs
              font-semibold text-blue-800 hover:bg-blue-100 focus-visible:outline-blue-600"
          >
            <RefreshCw size={14} aria-hidden="true" />
            Regenerate
          </button>
        )}
      </div>

      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-xs font-medium text-slate-600">Username</dt>
          <dd className="mt-1 select-all break-all text-sm font-semibold text-slate-900">
            {form.username}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="text-xs font-medium text-slate-600">Temporary password</dt>
          <dd className="mt-1 select-all break-all font-mono text-sm text-slate-900">
            {showPassword ? form.password : "•".repeat(form.password.length)}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={secondaryButton}
          onClick={() => setShowPassword((previous) => !previous)}
          disabled={saving}
        >
          {showPassword ? (
            <EyeOff size={16} aria-hidden="true" />
          ) : (
            <Eye size={16} aria-hidden="true" />
          )}
          {showPassword ? "Hide password" : "Show password"}
        </button>

        <button
          type="button"
          className={secondaryButton}
          onClick={copyCredentials}
          disabled={saving}
        >
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          Copy credentials
        </button>

        <span className="sr-only" role="status">
          {copied ? "Credentials copied" : ""}
        </span>
      </div>
    </section>
  );

  const errorMessage = error && (
    <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
      {error}
    </p>
  );

  return (
    <div className="w-full min-w-0 bg-white text-slate-900">
      <style>{motionStyles}</style>

      <header className="border-b border-slate-200 bg-slate-50 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#122738] text-white">
            {review ? (
              <Check size={19} aria-hidden="true" />
            ) : (
              <UserPlus size={19} aria-hidden="true" />
            )}
          </span>

          <div>
            <h3 className="font-semibold text-[#122738]">
              {review ? "Review employee profile" : "Employee details"}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              {review
                ? "Check the details and copy the credentials before registering."
                : "Enter the employee’s details and select their job role."}
            </p>
          </div>
        </div>
      </header>

      {review ? (
        <div key="review" className="ming-register-step space-y-4 p-4 sm:p-6">
          <section aria-label="Employee profile" className="rounded-2xl bg-[#122738] p-4 text-white">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 font-semibold"
              >
                {initials}
              </span>
              <div className="min-w-0">
                <h4 className="break-words font-semibold">{form.name.trim()}</h4>
                <p className="text-sm text-slate-200">
                  {DISPLAY_LABELS[form.jobRole] ?? form.jobRole}
                </p>
              </div>
            </div>

            <dl className="mt-4 grid gap-3 border-t border-white/15 pt-4 sm:grid-cols-2">
              {[
                ["Department", DISPLAY_LABELS[form.department] ?? form.department],
                ["Email address", form.email],
                ["Age", form.age],
                ["Phone number", form.phoneNumber],
                ["ZKTeco user ID/PIN", form.deviceUserId],
                ["Address", form.address.trim()],
              ].filter(([, value]) => value).map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-slate-300">{label}</dt>
                  <dd className="mt-0.5 break-words text-sm font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {credentialsCard}
          {errorMessage}

          <div className="grid gap-2 border-t border-slate-200 pt-4 sm:flex sm:justify-end">
            <button
              type="button"
              className={secondaryButton}
              disabled={saving}
              onClick={() => {
                setError("");
                setShowPassword(false);
                setReview(false);
              }}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back to edit
            </button>

            <button
              type="button"
              className={primaryButton}
              disabled={saving}
              onClick={confirmRegistration}
            >
              {saving ? (
                <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" />
              ) : (
                <Check size={16} aria-hidden="true" />
              )}
              {saving ? "Registering…" : "Register employee"}
            </button>
          </div>
        </div>
      ) : (
        <form
          key="details"
          onSubmit={openReview}
          className="ming-register-step space-y-4 p-4 sm:p-6"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Full name">
                <input
                  required
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  placeholder="Enter full name"
                  className={inputClass}
                />
              </Field>
            </div>

            <div className="sm:col-span-2">
              <Field label="Email address">
                <input
                  required
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="name@example.com"
                  className={inputClass}
                />
              </Field>
            </div>

            <Field label="Phone number (optional)">
              <input
                name="phoneNumber"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{10}"
                title="Enter exactly 10 digits"
                placeholder="0771234567"
                value={form.phoneNumber}
                onChange={handleChange}
                className={inputClass}
              />
            </Field>

            <Field label="ZKTeco user ID/PIN (optional)">
              <input
                name="deviceUserId"
                value={form.deviceUserId}
                onChange={handleChange}
                maxLength={32}
                placeholder="Enter the ID assigned on the device"
                className={inputClass}
              />
            </Field>

            <Field label="Age (optional)">
              <input
                name="age"
                type="number"
                min="16"
                max="100"
                step="1"
                value={form.age}
                onChange={handleChange}
                className={inputClass}
              />
            </Field>

            <Field label="Department">
              <select
                required
                name="department"
                value={form.department}
                onChange={handleChange}
                className={inputClass}
              >
                <option value="">Select department</option>
                {Object.keys(DEPARTMENT_ROLES).map((department) => (
                  <option key={department} value={department}>
                    {DISPLAY_LABELS[department] ?? department}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Job role">
              <select
                required
                disabled={!form.department}
                name="jobRole"
                value={form.jobRole}
                onChange={handleChange}
                className={inputClass}
              >
                <option value="">
                  {form.department ? "Select job role" : "Choose a department first"}
                </option>
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {DISPLAY_LABELS[role] ?? role}
                  </option>
                ))}
              </select>
            </Field>

            <div className="sm:col-span-2">
              <Field label="Address (optional)">
                <textarea
                  name="address"
                  rows={2}
                  value={form.address}
                  onChange={handleChange}
                  placeholder="Enter address"
                  className={inputClass}
                />
              </Field>
            </div>
          </div>

          {credentialsCard}
          {errorMessage}

          <div className="grid gap-2 border-t border-slate-200 pt-4 sm:flex sm:justify-end">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>

            <button type="submit" className={primaryButton}>
              Review profile
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}