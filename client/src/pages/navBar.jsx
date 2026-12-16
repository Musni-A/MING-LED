import {
  createElement,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ChevronRight,
  LogOut,
  PackageCheckIcon,
  Repeat2Icon,
  LayoutDashboard,
  TrendingUp,
  User,
  UserCheck,
  X,
} from "lucide-react";

import { canVisit, homeForRole, subscribeAccount } from "./commonFun/account";
import { preloadPage } from "./commonFun/pageModules";
import { handleLogout } from "./commonFun/logout";
import { loggedOut } from "../api/userAPI";
import BrandLogo from "./brandLogo";
import { installedApp } from "../mobile";

const MENU = [
  {
    label: "Dashboard",
    path: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Employees",
    path: "/employee",
    icon: User,
  },
  {
    label: "Finished goods",
    path: "/finishedGoods",
    icon: PackageCheckIcon,
  },
  {
    label: "Parts inventory",
    path: "/inventory",
    icon: Repeat2Icon,
  },
  {
    label: "Attendance",
    path: "/attendance",
    icon: UserCheck,
  },
  {
    label: "Reports",
    path: "/reports",
    icon: TrendingUp,
  },
];

const DESKTOP_QUERY = "(min-width: 64rem)";

const mobileLinks = [
  { path: "/dashboard", label: "Home", icon: LayoutDashboard },
  { path: "/finishedGoods", label: "Goods", icon: PackageCheckIcon },
  { path: "/inventory", label: "Parts", icon: Repeat2Icon },
  { path: "/attendance", label: "Attendance", icon: UserCheck },
  { path: "/reports", label: "Reports", icon: TrendingUp },
  { path: "/profile", label: "Profile", icon: User },
];

const focusStyle =
  "focus-visible:outline focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-blue-500";

const MotionDiv = motion.div;
const MotionSpan = motion.span;

function isDesktop() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function subscribeToWidth(update) {
  const query = window.matchMedia(DESKTOP_QUERY);

  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

// Used by both the mobile drawer and the sign-out confirmation.
// A native dialog keeps keyboard focus inside while open.
function Modal({ children, onDismiss, className, ...labels }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();

    return () => dialog.close();
  }, []);

  return (
    <dialog
      {...labels}
      ref={ref}
      className={className}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onDismiss();
        }
      }}
    >
      {children}
    </dialog>
  );
}

export default function NavBar({ sidebarOpen, setSidebarOpen }) {
  const navigate = useNavigate();
  const desktop = useSyncExternalStore(subscribeToWidth, isDesktop, () => true);
  const reduceMotion = useReducedMotion();

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const navSpring = reduceMotion
    ? { duration: 0 }
    : { type: "spring", stiffness: 240, damping: 29, mass: 0.85 };

  const accountSnapshot = useSyncExternalStore(
    subscribeAccount,
    () => `${localStorage.getItem("name") ?? ""}|${localStorage.getItem("userDepartment") ?? ""}|${localStorage.getItem("jobRole") ?? ""}`,
    () => ""
  );
  const [rawName, rawDepartment, jobRole] = accountSnapshot.split("|");
  const userName = rawName?.trim() || "User";
  const department = rawDepartment || "Guest";

  const visibleItems = MENU.filter((item) => canVisit(jobRole, item.path));
  const drawerOpen = !desktop && sidebarOpen;
  const modalOpen = drawerOpen || showLogoutConfirm;

  // Close the mobile drawer when switching to desktop.
  useEffect(() => {
    if (desktop && sidebarOpen) {
      setSidebarOpen(false);
    }
  }, [desktop, sidebarOpen, setSidebarOpen]);

  // Restore the page's previous scroll setting when the dialog closes.
  useEffect(() => {
    if (!modalOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [modalOpen]);

  function closeDrawer() {
    setSidebarOpen(false);
  }

  function openLogoutConfirm() {
    setLogoutError("");
    setShowLogoutConfirm(true);
  }

  function closeLogoutConfirm() {
    if (!isLoggingOut) {
      setShowLogoutConfirm(false);
    }
  }

  async function signOut() {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    setLogoutError("");

    try {
      await loggedOut();
      handleLogout(navigate);
      setShowLogoutConfirm(false);
      closeDrawer();
    } catch {
      setLogoutError("Sign-out could not be confirmed. Please try again.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  const panel = (
    <div className="flex h-full min-h-0 flex-col bg-gradient-to-b from-[#122738] via-[#112b41] to-[#0d2340] text-white">
      <header className="flex items-center justify-between border-b border-white/10 px-5 py-5">
        <Link
          to={homeForRole(jobRole)}
          onClick={closeDrawer}
          aria-label="Ming LED Systems home"
          className={`rounded-xl ${focusStyle}`}
        >
          <BrandLogo inverse />
        </Link>

        {!desktop && (
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close navigation"
            className={`grid h-11 w-11 place-items-center rounded-lg hover:bg-white/10 ${focusStyle}`}
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
      </header>

      <nav
        aria-label="Main navigation"
        className="min-h-0 flex-1 overflow-y-auto px-3 py-6"
      >
        <p className="mb-3 px-3 text-[0.65rem] font-bold uppercase tracking-[0.18em] text-blue-200/80">
          Workspace
        </p>

        <ul className="space-y-1">
          {visibleItems.map(({ path, label, icon }) => {
            const iconElement = createElement(icon, {
              size: 19,
              "aria-hidden": true,
            });

            return (
              <li key={path}>
                <NavLink
                  to={path}
                  onPointerEnter={preloadPage}
                  onFocus={preloadPage}
                  onClick={closeDrawer}
                  className={({ isActive, isPending }) =>
                    `relative flex min-h-11 items-center gap-3 rounded-xl px-3 py-3
                     text-sm font-medium transition-colors motion-reduce:transition-none
                     ${focusStyle}
                     ${
                       isActive
                         ? "text-blue-950"
                         : isPending ? "bg-white/10 text-white" : "text-slate-200 hover:bg-white/10 hover:text-white"
                     }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <MotionDiv
                          layoutId="activeNavIndicator"
                          className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-50 to-blue-100 shadow-sm shadow-blue-950/10"
                          initial={false}
                          transition={navSpring}
                        />
                      )}

                      <span className="relative z-10 flex w-full items-center gap-3">
                        <MotionSpan
                          aria-hidden="true"
                          animate={{ scale: isActive ? 1.06 : 1 }}
                          transition={navSpring}
                          className="shrink-0"
                        >
                          {iconElement}
                        </MotionSpan>
                        <span className="flex-1">{label}</span>
                        <AnimatePresence initial={false}>
                          {isActive && (
                            <MotionSpan
                              key="active-chevron"
                              initial={reduceMotion ? false : { opacity: 0, x: -7 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={{ opacity: 0, x: -4 }}
                              transition={navSpring}
                              aria-hidden="true"
                            >
                              <ChevronRight size={16} />
                            </MotionSpan>
                          )}
                        </AnimatePresence>
                      </span>
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>

        {visibleItems.length === 0 && (
          <p className="px-3 text-sm leading-relaxed text-slate-300">
            No menu items are assigned to this role.
          </p>
        )}
      </nav>

      <footer className="border-t border-white/10 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-100 font-semibold text-blue-950 ring-2 ring-blue-200/20"
            >
              {userName.charAt(0).toUpperCase()}
            </span>

            <div className="min-w-0">
              <p title={userName} className="truncate text-sm font-semibold">
                {userName}
              </p>
              <p title={department} className="truncate text-xs text-slate-300">
                {department}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openLogoutConfirm}
            className={`mt-3 flex min-h-11 w-full items-center gap-3 rounded-xl
              px-3 text-sm text-slate-200 transition-colors hover:bg-white/10 ${focusStyle}`}
          >
            <LogOut size={18} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </footer>
    </div>
  );

  return (
    <>
      {installedApp && !desktop && (
        <nav className="ming-mobile-tabs" aria-label="Quick navigation">
          {mobileLinks.filter(({ path }) => canVisit(jobRole, path) &&
            !(jobRole === "Admin" && path === "/reports")).map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} onPointerDown={preloadPage}>
              {createElement(Icon, { size: 20, "aria-hidden": true })}
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      )}
      {desktop && (
        <aside className="sticky top-0 h-[100dvh] w-64 shrink-0 self-start">
          {panel}
        </aside>
      )}

      {drawerOpen && (
        <Modal
          aria-label="Navigation"
          onDismiss={closeDrawer}
          className="fixed inset-y-0 left-0 right-auto m-0 h-[100dvh] max-h-none
            w-72 max-w-[90vw] border-0 bg-transparent p-0 shadow-xl
            backdrop:bg-slate-950/55"
        >
          {panel}
        </Modal>
      )}

      {showLogoutConfirm && (
        <Modal
          aria-labelledby="ming-signout-title"
          aria-describedby="ming-signout-description"
          onDismiss={closeLogoutConfirm}
          className="fixed inset-0 m-auto w-96 max-w-[calc(100vw-2rem)]
            rounded-2xl border-0 bg-white p-0 text-slate-900 shadow-xl
            backdrop:bg-slate-950/55"
        >
          <div className="p-6">
            <LogOut
              size={24}
              aria-hidden="true"
              className="mb-4 text-red-700"
            />

            <h2 id="ming-signout-title" className="text-xl font-semibold">
              Sign out of MING LED?
            </h2>

            <p
              id="ming-signout-description"
              className="mt-2 text-sm leading-6 text-slate-600"
            >
              Sign in again to open your workspace.
            </p>

            {logoutError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {logoutError}
              </p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-3 text-sm font-semibold">
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={closeLogoutConfirm}
                className={`min-h-11 rounded-lg border border-slate-300
                  hover:bg-slate-50 ${focusStyle}`}
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isLoggingOut}
                onClick={signOut}
                className={`min-h-11 rounded-lg bg-red-700 text-white
                  hover:bg-red-800 disabled:opacity-60 ${focusStyle}`}
              >
                {isLoggingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
