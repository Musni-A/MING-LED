import { clearAccount } from "./account";

export function handleLogout(navigate) {
  clearAccount();
  navigate("/", { replace: true });
}
