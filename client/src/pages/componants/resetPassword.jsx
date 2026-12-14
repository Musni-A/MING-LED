
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LockKeyhole, CheckCircle2 } from "lucide-react";
import { resetPassword } from "../../api/userAPI";
import { clearAccount, passwordError } from "../commonFun/account";

export default function ResetPassword() {
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const token = new URLSearchParams(hash.slice(1)).get("token") || new URLSearchParams(search).get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    const validationError = passwordError(password);
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      await resetPassword(token, password);
      clearAccount();
      setSuccess(true);
      setPassword("");
      setConfirmPassword("");
      navigate("/reset-password", { replace: true });
    } catch (err) {
      const data = err.response?.data;
      setError(data?.message || "Password reset failed. Please try again.");
      if (data?.code === "INVALID_RESET_LINK") navigate("/reset-password", { replace: true });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 via-white to-slate-100 px-4 py-10">

      <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl sm:p-10">

        {success ? (
          <div role="status" className="text-center">
            <CheckCircle2
              size={56}
              className="mx-auto text-green-600"
            />

            <h1 className="mt-5 text-2xl font-bold">
              Password Updated!
            </h1>

            <p className="mt-3 text-slate-500">
              Sign in again with your new password.
            </p>

            <Link
              to="/"
              className="mt-8 block rounded-xl bg-blue-700 py-3 text-center font-semibold text-white"
            >
              Login Now
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
              <LockKeyhole size={26} />
            </div>

            <h1 className="text-3xl font-bold text-slate-900">
              Reset Password
            </h1>

            <p className="mt-3 text-sm text-slate-500">
              Use at least 12 characters, up to 72 UTF-8 bytes.
            </p>

            {!token ? (
              <div role="alert" className="mt-6 text-sm text-red-600">
                {error || "Open the link from your email or request a new one."}
                <Link
                  to="/forgot-password"
                  className="ml-1 font-semibold underline"
                >
                  Forgot Password
                </Link>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="mt-8 space-y-5"
              >
                <div>
                  <label htmlFor="password" className="mb-2 block text-sm font-semibold">
                    New Password
                  </label>

                  <input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={72}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="confirm" className="mb-2 block text-sm font-semibold">
                    Confirm Password
                  </label>

                  <input
                    id="confirm"
                    type="password"
                    autoComplete="new-password"
                    maxLength={72}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-600"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-sm text-red-600">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-blue-700 py-3.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {loading ? "Updating..." : "Reset Password"}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
