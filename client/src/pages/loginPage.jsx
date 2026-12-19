import { useState } from "react";
import { getUser } from "../api/userAPI";
import { Link, useNavigate } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import { LoaderIcon } from "lucide-react";
import { homeForRole, saveAccount } from "./commonFun/account";
import BrandLogo from "./brandLogo";
import { installedApp } from "../mobile";

function LoginPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", password: "" });
  const [login, setLogin] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLogin(true);

    try {
      const response = await getUser(form);
      const user = response.data?.sendUser;
      if (!user?._id || !user.jobRole) {
        toast.error("The login service returned an unexpected response. Check the API address.");
        return;
      }
      saveAccount(user);
      navigate(homeForRole(user.jobRole), { replace: true });
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
        err.response?.data?.Message ||
        (err.request && !err.response
          ? "Could not reach the MING LED server. Check your connection and try again."
          : "Could not complete sign-in. Please try again.")
      );
    } finally {
      setLogin(false);
    }
  };
  
  return (
    <>
      <div><Toaster/></div>
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#f4f8fc] via-blue-50 to-blue-100 px-4 py-8 font-sans">

        {/* Background gradient circles */}
        <div className="absolute w-96 h-96 rounded-full -top-32 -right-32 pointer-events-none"
          style={{background:"radial-gradient(circle, rgba(37,99,235,0.09) 0%, transparent 70%)"}} />
        <div className="absolute w-80 h-80 rounded-full -bottom-32 -left-32 pointer-events-none"
          style={{background:"radial-gradient(circle, rgba(59,130,246,0.06) 0%, transparent 70%)"}} />

        {/* Card */}
        <div className="relative z-10 w-full max-w-md rounded-3xl border border-white/80 bg-white/90 p-8 shadow-2xl shadow-blue-950/10 backdrop-blur-xl">

          {/* Logo */}
          <BrandLogo className="mb-8 justify-center" />
          
          <div className="flex flex-col items-center mb-6">
            <h2 className="text-2xl font-bold text-slate-800">Welcome Back</h2>
            <p className="text-sm text-slate-500 mt-1">Sign in to your account</p>
          </div>

          <div className="flex flex-col gap-4">

            <form onSubmit={handleSubmit}>
              <div className="flex flex-col gap-4">
                {/* Username or verified email */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm text-slate-700 font-semibold">
                    Username or verified email
                  </label>
                  <input
                    required
                    name="username"
                    value={form.username}
                    onChange={handleChange}
                    type="text"
                    autoComplete="username"
                    placeholder="Username or email"
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                {/* Password */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm text-slate-700 font-semibold">Password</label>
                  <input 
                    name="password"
                    required
                    autoComplete="current-password"
                    value={form.password} 
                    onChange={handleChange} 
                    type="password" 
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                {/* Submit */}
                <button 
                  type="submit"
                  disabled={login}
                  className="mt-2 flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#122738] to-blue-600 py-3 text-base font-bold text-white shadow-lg shadow-blue-900/20 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-900/25 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none"
                >
                  { !login ? "Login →" : <LoaderIcon className="animate-spin" size={20} /> }
                </button>
              </div>
            </form>
            <Link className="text-sm font-semibold text-blue-700 hover:underline" to="/forgot-password">
              Forgot Password?
            </Link>

            <p className="text-center text-slate-600 text-sm mt-2">
              Secure access for MING team members
            </p>
            {!installedApp && /iPhone|iPad|iPod/.test(navigator.userAgent) && (
              <details className="rounded-xl bg-blue-50 p-3 text-sm leading-6 text-slate-700">
                <summary className="cursor-pointer font-semibold text-blue-800">Install MING LED on this device</summary>
                <p className="mt-2">In Safari, tap Share and choose Add to Home Screen. Enable Open as Web App if shown, then tap Add.</p>
              </details>
            )}

          </div>
        </div>
      </div>
    </>
  );
}

export default LoginPage;
