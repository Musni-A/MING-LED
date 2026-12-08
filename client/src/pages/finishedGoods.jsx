import NavBar from "./navBar";
import { useEffect, useState } from "react";
import TopBar from "./topBar";
import { Link, useNavigate } from "react-router-dom";
import FinishingGoods from "./componants/finishingGoods";
import WideTableComponent from "./componants/deliverProduct";
import { checkUserAuthentication } from "./commonFun/fetchData";
import { Toaster, toast } from 'react-hot-toast';


export default function Dashboard() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showDeliveryHistory, setShowDeliveryHistory] = useState('hidden');
  const navigate = useNavigate()
  const jobRole = localStorage.getItem('jobRole');
  useEffect(()=>{
    if(jobRole === "Component-parts-SK"){
      navigate('/inventory');
    }
    if(jobRole === "Factory-Staff"){
      navigate('/reports');
    }
  })
  
  // useEffect(() => {
  //   checkUserAuthentication(navigate, toast);
  // },[])
  return<>
      <div className="fixed flex h-dvh min-h-0 w-full overflow-hidden bg-[#f4f8fc] font-sans">
        <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
          <div className="flex min-w-0 flex-1 flex-col">
              <TopBar setSidebarOpen={setSidebarOpen} />
              <div className="min-h-0 flex-1 overflow-y-auto">
                <WideTableComponent showDeliveryHistory={showDeliveryHistory} setShowDeliveryHistory={setShowDeliveryHistory}/>
                <FinishingGoods showDeliveryHistory={showDeliveryHistory} setShowDeliveryHistory={setShowDeliveryHistory}/>
              </div>
          </div>
      </div>
    </>
  }