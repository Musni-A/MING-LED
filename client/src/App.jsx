import { lazy, Suspense } from "react";
import { createBrowserRouter, Link, redirect, RouterProvider } from "react-router-dom";
import { API, checkUser } from "./api/userAPI";
import { canVisit, clearAccount, homeForRole, saveAccount } from "./pages/commonFun/account";
import LoginPage from "./pages/loginPage";
import NotFound from "./pages/componants/notFound";
import ForgotPassword from "./pages/componants/forgotPassword";
import ResetPassword from "./pages/componants/resetPassword";

const Employee = lazy(() => import("./pages/employee"));
const Inventory = lazy(() => import("./pages/inventory"));
const Reports = lazy(() => import("./pages/reports"));
const Attendance = lazy(() => import("./pages/attendance"));
const UserProfile = lazy(() => import("./pages/userProfile"));
const FinishedGoods = lazy(() => import("./pages/finishedGoods"));
const Dashboard = lazy(() => import("./pages/dashboard"));

// Verify the server session before rendering a role-specific page.
async function loadAccount(path) {
  if (path === "/" && localStorage.getItem("loggedIn") !== "true") return null;
  try {
    const { data: user } = await checkUser();
    saveAccount(user);
    if (!canVisit(user.jobRole, path) || path === "/") {
      return redirect(homeForRole(user.jobRole));
    }
    return user;
  } catch (error) {
    if (error.response?.status !== 401) throw error;
    clearAccount();
    return path === "/" ? null : redirect("/");
  }
}

function AccountError() {
  return (
    <main className="grid min-h-screen place-content-center gap-4 bg-slate-50 p-6 text-center">
      <h1 className="text-xl font-semibold">Could not open this page</h1>
      <p>Check your connection and try again.</p>
      <button className="rounded-xl bg-blue-700 p-3 text-white" onClick={() => window.location.reload()}>
        Try again
      </button>
      <Link to="/" onClick={clearAccount} className="text-blue-700">Back to login</Link>
    </main>
  );
}

function accountPage(path, element) {
  const loading = <p role="status" className="p-8 text-center text-slate-600">Loading…</p>;
  return {
    path,
    element: <Suspense fallback={loading}>{element}</Suspense>,
    loader: () => loadAccount(path),
    hydrateFallbackElement: loading,
    errorElement: <AccountError />,
  };
}

const router = createBrowserRouter([
  accountPage("/", <LoginPage />),
  accountPage("/dashboard", <Dashboard />),
  accountPage("/finishedGoods", <FinishedGoods />),
  accountPage("/employee", <Employee />),
  accountPage("/inventory", <Inventory />),
  accountPage("/reports", <Reports />),
  accountPage("/attendance", <Attendance />),
  accountPage("/profile", <UserProfile />),
  { path: "/registerEmpoloyee", loader: () => redirect("/employee?register=1") },
  { path: "/forgot-password", element: <ForgotPassword /> },
  { path: "/reset-password", element: <ResetPassword /> },
  { path: "*", element: <NotFound /> },
]);

// A wrong password also returns 401. Redirect only for an expired session.
API.interceptors.response.use(undefined, (error) => {
  if (error.response?.data?.code === "SESSION_EXPIRED" && error.config?.url !== "/me") {
    clearAccount();
    router.navigate("/", { replace: true });
  }
  return Promise.reject(error);
});

export default function App() {
  return <RouterProvider router={router} />;
}
