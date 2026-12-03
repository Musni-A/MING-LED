import NavBar from "./navBar";
import TopBar from "./topBar";
import { useState } from "react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Toaster } from 'react-hot-toast';

export default function Reports(){
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const navigate = useNavigate();

    const jobRole = localStorage.getItem('jobRole');
    useEffect(()=>{
        if(jobRole === "Component-parts-SK"){
            navigate('/inventory');
        }
        if(jobRole === "Finishing-goods-SK"){
            navigate('/finishedGoods');
        }
    }, []);

    return<>
    <div  className=" flex h-screen bg-[#e0edfa] font-sans relative">
        <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        <div className="flex-1 flex flex-col min-w-0">
            <TopBar setSidebarOpen={setSidebarOpen}/>
            <div className="h-full overflow-y-scroll" onClick={() =>setSidebarOpen(false)}>
            </div>
        </div>
    </div>
    </>
}