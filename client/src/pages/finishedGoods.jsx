import NavBar from "./navBar";
import { useState } from "react";
import TopBar from "./topBar";
import FinishingGoods from "./componants/finishingGoods";
import WideTableComponent from "./componants/deliverProduct";

export default function FinishedGoods() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showDeliveryHistory, setShowDeliveryHistory] = useState('hidden');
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
