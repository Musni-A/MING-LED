import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import NavBar from "./navBar";
import TopBar from "./topBar";
import PartsList from "./componants/partsList";
import PartsHistoryViewer from "./componants/partsHistory";

const inventoryStyles = `
  @keyframes ming-inventory-view-in {
    from {
      opacity: 0;
      transform: translateY(5px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .ming-inventory-layout {
    height: 100vh;
    height: 100dvh;
  }

  @media (prefers-reduced-motion: no-preference) {
    .ming-inventory-view {
      animation: ming-inventory-view-in 180ms ease-out;
    }
  }
`;

export default function Inventory() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [partsHistoryViewerOpen, setPartsHistoryViewerOpen] = useState(false);

  const jobRole = localStorage.getItem("jobRole");

  if (jobRole === "Finishing-goods-SK") {
    return <Navigate to="/finishedGoods" replace />;
  }

  if (jobRole === "Factory-Staff") {
    return <Navigate to="/reports" replace />;
  }

  return (
    <div className="ming-inventory-layout fixed flex w-full overflow-hidden bg-[#f4f8fc] font-sans text-slate-900">
      <style>{inventoryStyles}</style>
      <Toaster position="top-right" />

      <NavBar
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="shrink-0">
          <TopBar setSidebarOpen={setSidebarOpen} />
        </div>

        <div
          key={partsHistoryViewerOpen ? "parts-history" : "parts-list"}
          className="ming-inventory-view min-h-0 min-w-0 flex-1 overflow-y-auto"
        >
          {partsHistoryViewerOpen ? (
            <PartsHistoryViewer
              partsHistoryViewerOpen={partsHistoryViewerOpen}
              setPartsHistoryViewerOpen={setPartsHistoryViewerOpen}
            />
          ) : (
            <PartsList
              partsHistoryViewerOpen={partsHistoryViewerOpen}
              setPartsHistoryViewerOpen={setPartsHistoryViewerOpen}
            />
          )}
        </div>
      </div>
    </div>
  );
}