
import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail, ArrowRight, CheckCircle } from "lucide-react";
// import api from "../services/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();

    setLoading(true);
    setError("");
    setMessage("");

    // try {
    //   const response = await api.post(
    //     "/auth/forgot-password",
    //     { email }
    //   );

    //   setMessage(response.data.message);
    // } catch (err) {
    //   setError(
    //     err.response?.data?.message ||
    //     "Something went wrong. Please try again."
    //   );
    // } finally {
    //   setLoading(false);
    // }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-white to-blue-100 px-4 py-10">

      <div className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-7 shadow-xl sm:p-10">

        <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
          <Mail size={26} />
        </div>

        <h1 className="text-3xl font-bold text-slate-900">
          Forgot Password?
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-500">
          Enter your registered email address.
          A password reset link will be sent if the account exists.
        </p>

        {message ? (
          <div role="status" className="mt-7 rounded-xl bg-green-50 p-4 text-green-700">
            <CheckCircle className="mb-2" />
            {message}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-8 space-y-5">

            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Email Address
              </label>

              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="employee@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}

            <button
              disabled={loading}
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 py-3.5 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60"
            >
              {loading ? "Sending..." : "Send Reset Link"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>
        )}

        <Link
          to="/"
          className="mt-6 block text-center text-sm font-semibold text-blue-700 hover:underline"
        >
          Back to Login
        </Link>
      </div>
    </main>
  );
}
