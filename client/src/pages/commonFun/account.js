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

export function saveAccount(user) {
  localStorage.setItem("name", user.name);
  localStorage.setItem("jobRole", user.jobRole);
  localStorage.setItem("loggedIn", "true");
  localStorage.setItem("userId", user._id);
  localStorage.setItem("userDepartment", user.department);
  localStorage.setItem("imageUrl", user.imageUrl || "");
}

export function clearAccount() {
  for (const key of ["loggedIn", "userDepartment", "jobRole", "userId", "name", "userName", "imageUrl"]) {
    localStorage.removeItem(key);
  }
}

export function passwordError(password) {
  if (!password.trim() || Array.from(password).length < 12) return "Use at least 12 characters.";
  if (new TextEncoder().encode(password).length > 72) return "Use no more than 72 UTF-8 bytes.";
  return "";
}
