import { Toaster } from "react-hot-toast";
import Profile from "./componants/profile";
import NavBar from "./navBar";
import TopBar from "./topBar";
import { useState } from "react";

export default function UserProfile(){
    const [sidebarOpen, setSidebarOpen] = useState(false);
    return<>
    <Toaster/>
    <div className="relative flex h-dvh min-h-0 overflow-hidden bg-[#f4f8fc] font-sans">
        <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        <div className="flex min-w-0 flex-1 flex-col">
            <TopBar setSidebarOpen={setSidebarOpen}/>
            <div className="min-h-0 flex-1 overflow-y-auto" onClick={() =>setSidebarOpen(false)}>
                <Profile/>
            </div>
        </div>
    </div>
    </>
}