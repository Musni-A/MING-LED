import NavBar from "./navBar";
import TopBar from "./topBar";
import { useState } from "react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Toaster } from 'react-hot-toast';
import PartsList from "./componants/partsList";
import PartsHistoryViewer from "./componants/partsHistory";


export default function Inventory(){
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [partsHistoryViewerOpen, setPartsHistoryViewerOpen] = useState(false)
  const jobRole = localStorage.getItem('jobRole');
    useEffect(()=>{
      if(jobRole === "Finishing-goods-SK"){
        navigate('/finishedGoods');
      }
      if(jobRole === "Factory-Staff"){
        navigate('/reports');
      }
    })

  return<>
  <Toaster/>
  <div className=" flex sm:h-screen font-sans relative">
    <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
    <div className="flex-1 flex flex-col min-w-0">
      <TopBar setSidebarOpen={setSidebarOpen}/>
      <div className="h-full  flex justify-between overflow-y-auto"
        onClick={() => setSidebarOpen(false)}>
          {!partsHistoryViewerOpen &&
            <PartsList setPartsHistoryViewerOpen={setPartsHistoryViewerOpen} partsHistoryViewerOpen={partsHistoryViewerOpen} />
          }
          { partsHistoryViewerOpen &&
            <PartsHistoryViewer setPartsHistoryViewerOpen={setPartsHistoryViewerOpen} partsHistoryViewerOpen={partsHistoryViewerOpen} />
          }
      </div>
    </div>
  </div>
  </>
}