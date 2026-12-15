export const DEPARTMENT_ROLES = {
  Admin: ["Admin"],
  "Store-keeper": ["Component-parts-SK", "Finishing-goods-SK"],
  Factory: ["Factory-Staff"],
};

export const DEPARTMENTS = Object.keys(DEPARTMENT_ROLES);

const homeByRole = {
  Admin: "/dashboard",
  "Component-parts-SK": "/inventory",
  "Finishing-goods-SK": "/finishedGoods",
  "Factory-Staff": "/reports",
};

export function homeForRole(role) {
  return Object.hasOwn(homeByRole, role) ? homeByRole[role] : "/profile";
}

export function canVisit(role, path) {
  return role === "Admin" || path === "/profile" || path === homeForRole(role);
}

// Only reuse the identity and role received from the server in this tab.
// Reloads must verify the cookie, even if localStorage still has a role.
let recentIdentity = null;
let expiresAt = 0;

export function recentAccount() {
  return performance.now() < expiresAt ? recentIdentity : null;
}

export function saveAccount(user) {
  recentIdentity = { _id: user._id, jobRole: user.jobRole };
  expiresAt = performance.now() + 30_000;
  localStorage.setItem("name", user.name);
  localStorage.setItem("jobRole", user.jobRole);
  localStorage.setItem("loggedIn", "true");
  localStorage.setItem("userId", user._id);
  localStorage.setItem("userDepartment", user.department);
  localStorage.setItem("imageUrl", user.imageUrl || "");
  window.dispatchEvent(new Event("ming-account-updated"));
}

export function clearAccount() {
  recentIdentity = null;
  expiresAt = 0;
  for (const key of ["loggedIn", "userDepartment", "jobRole", "userId", "name", "userName", "imageUrl"]) {
    localStorage.removeItem(key);
  }
  window.dispatchEvent(new Event("ming-account-updated"));
}

export function subscribeAccount(listener) {
  window.addEventListener("ming-account-updated", listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener("ming-account-updated", listener);
    window.removeEventListener("storage", listener);
  };
}

export function passwordError(password) {
  if (!password.trim() || Array.from(password).length < 12) return "Use at least 12 characters.";
  if (new TextEncoder().encode(password).length > 72) return "Use no more than 72 UTF-8 bytes.";
  return "";
}
