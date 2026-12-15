import { useState, useSyncExternalStore } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Bell, ChevronRight, Menu } from "lucide-react";
import { subscribeAccount } from "./commonFun/account";
import { preloadPage } from "./commonFun/pageModules";

const PAGE_TITLES = {
  dashboard: "Dashboard",
  employee: "Employees",
  attendance: "Attendance",
  finishedGoods: "Finished goods",
  inventory: "Parts inventory",
  reports: "Reports",
  profile: "My profile",
};

const ROLE_LABELS = {
  Admin: "Administrator",
  "Component-parts-SK": "Parts storekeeper",
  "Finishing-goods-SK": "Finished goods storekeeper",
  "Factory-Staff": "Factory staff",
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const focusStyle =
  "focus-visible:outline focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-blue-600";

export default function TopBar({
  setSidebarOpen,
  onOpenNotifications,
  unreadCount = 0,
}) {
  const { pathname } = useLocation();
  const [profileLabelId] = useState(() => "topbar-profile-label");
  const accountVersion = useSyncExternalStore(
    subscribeAccount,
    () => `${localStorage.getItem("name") ?? ""}|${localStorage.getItem("jobRole") ?? ""}|${localStorage.getItem("imageUrl") ?? ""}`,
    () => ""
  );
  const [rawName, jobRole, imageUrl] = accountVersion.split("|");
  const userName = rawName?.trim() || "User";
  const roleLabel = ROLE_LABELS[jobRole] || jobRole || "Account";

  const section = pathname.split("/")[1];
  const pageTitle = PAGE_TITLES[section] || "Workspace";
  const initial = userName.charAt(0).toUpperCase();
  const today = dateFormatter.format(new Date());

  return (
    <header className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-blue-100/80 bg-white/95 px-3 py-2 shadow-[0_4px_18px_rgba(15,23,42,0.035)] backdrop-blur-xl sm:px-5 lg:px-8">
      {/* Current page and mobile menu */}
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open navigation"
          aria-haspopup="dialog"
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl
            border border-slate-200 text-slate-700 transition-colors
            hover:bg-slate-50 active:bg-slate-100 lg:hidden ${focusStyle}`}
        >
          <Menu size={21} aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <p className="mb-0.5 flex items-center gap-1.5 text-[0.6rem] font-bold uppercase tracking-[0.18em] text-blue-700">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
            Workspace
          </p>
          <h1 className="truncate text-base font-semibold tracking-tight text-[#122738] sm:text-xl">
            {pageTitle}
          </h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">{today}</p>
        </div>
      </div>

      {/* Notifications and profile */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-3">
        {onOpenNotifications && (
          <>
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} unread`
                  : "Notifications"
              }
              className={`relative grid h-11 w-11 place-items-center rounded-xl
                text-slate-600 transition-colors hover:bg-slate-100
                hover:text-[#122738] ${focusStyle}`}
            >
              <Bell size={20} aria-hidden="true" />

              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-0 top-0 flex h-[18px] min-w-[18px]
                    items-center justify-center rounded-full bg-red-700
                    px-1 text-[10px] font-bold text-white ring-2 ring-white"
                >
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            <span
              aria-hidden="true"
              className="hidden h-7 w-px bg-slate-200 sm:block"
            />
          </>
        )}

        <NavLink
          to="/profile"
          onPointerEnter={preloadPage}
          onFocus={preloadPage}
          aria-labelledby={profileLabelId}
          className={({ isActive }) =>
            `flex min-h-11 items-center gap-2.5 rounded-xl p-1.5
             transition-colors sm:px-2.5 ${focusStyle}
             ${isActive ? "bg-blue-100" : "hover:bg-slate-100"}`
          }
        >
          <span id={profileLabelId} className="sr-only">
            Open profile for {userName}
          </span>

          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full
              bg-gradient-to-br from-[#122738] to-blue-600 text-sm font-semibold text-white shadow-md shadow-blue-900/15 ring-2 ring-blue-50"
          >
            {imageUrl ? (
              <img
                src={imageUrl}
                alt=""
                className="h-full w-full rounded-full object-cover"
              />
            ) : (
              <p>
                {initial}
              </p>
            )}
          </span>

          <span className="hidden min-w-0 text-left sm:block">
            <span
              title={userName}
              className="block max-w-40 truncate text-sm font-semibold text-[#122738]"
            >
              {userName}
            </span>
            <span className="block text-xs text-slate-600">{roleLabel}</span>
          </span>

          <ChevronRight
            size={15}
            aria-hidden="true"
            className="hidden text-slate-500 sm:block"
          />
        </NavLink>
      </div>
    </header>
  );
}
