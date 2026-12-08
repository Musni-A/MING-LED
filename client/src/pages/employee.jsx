import { useEffect } from "react";
import NavBar from "./navBar";
import TopBar from "./topBar";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import UserList from "./componants/userList";
import RegisterPage from "./componants/registerUserPage";

export default function Employee(){
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [showForm, setShowForm] = useState(false)
    const navigate = useNavigate();

    useEffect(() => {
        const userRole = localStorage.getItem("jobRole");

        if (userRole === "Component-parts-SK") {
            navigate("/inventory", { replace: true });
        }
        if (userRole === "Finishing-goods-SK") {
            navigate("/finishedGoods", { replace: true });
        }
        if (userRole === "Factory-Staff") {
            navigate("/reports", { replace: true });
        }
    }, [navigate]);

    return<>
    <div className="relative flex h-dvh min-h-0 overflow-hidden bg-[#f4f8fc] font-sans">
        <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Modal */}
            
            <TopBar setSidebarOpen={setSidebarOpen}/>
            <div className="min-h-0 flex-1 overflow-y-auto" onClick={() =>setSidebarOpen(false)}>
                <UserList setShowForm={setShowForm} />
            </div>
        </div>
    </div>
    </>
}