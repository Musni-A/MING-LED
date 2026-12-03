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
    <div  className=" flex h-screen bg-[#e0edfa] font-sans overflow-hidden relative">
        <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
            {/* Modal */}
            
            <TopBar setSidebarOpen={setSidebarOpen}/>
            <div className="h-full overflow-y-auto" onClick={() =>setSidebarOpen(false)}>
                <UserList setShowForm={setShowForm} />
            </div>
        </div>
    </div>
    </>
}