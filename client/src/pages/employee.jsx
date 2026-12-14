import { useState } from "react";
import NavBar from "./navBar";
import TopBar from "./topBar";
import UserList from "./componants/userList";

export default function Employee() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="relative flex h-dvh min-h-0 overflow-hidden bg-[#f4f8fc] font-sans">
      <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar setSidebarOpen={setSidebarOpen} />
        <div className="min-h-0 flex-1 overflow-y-auto" onClick={() => setSidebarOpen(false)}>
          <UserList />
        </div>
      </div>
    </div>
  );
}
