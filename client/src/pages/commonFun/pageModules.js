export const pageModules = {
  "/dashboard": () => import("../dashboard"),
  "/finishedGoods": () => import("../finishedGoods"),
  "/employee": () => import("../employee"),
  "/inventory": () => import("../inventory"),
  "/reports": () => import("../reports"),
  "/attendance": () => import("../attendance"),
  "/profile": () => import("../userProfile"),
};

// Warm the code on intent. The router handles errors if navigation is attempted.
export function preloadPage(event) {
  const load = pageModules[event.currentTarget.pathname];
  if (load && !navigator.connection?.saveData) load().catch(() => {});
}
