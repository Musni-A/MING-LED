import { useEffect, useState } from "react";
import { TrendingUp } from "lucide-react";
import { useNavigate } from "react-router-dom";

import NavBar from "./navBar";
import TopBar from "./topBar";

export default function Reports() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const jobRole = localStorage.getItem("jobRole");

  useEffect(() => {
    if (jobRole === "Component-parts-SK") {
      navigate("/inventory", { replace: true });
    } else if (jobRole === "Finishing-goods-SK") {
      navigate("/finishedGoods", { replace: true });
    }
  }, [jobRole, navigate]);

  return (
    <div className="relative flex h-dvh min-h-0 overflow-hidden bg-[#f4f8fc] font-sans">
      <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar setSidebarOpen={setSidebarOpen} />
        <main className="min-h-0 flex-1 overflow-y-auto bg-[#f4f8fc] p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <section className="overflow-hidden rounded-[1.75rem] border border-blue-100 bg-white shadow-xl shadow-blue-950/[0.04]">
              <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_auto] lg:items-center lg:p-14">
                <div>
                  <p className="mb-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                    Insights workspace
                  </p>
                  <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
                    Reports
                  </h2>
                  <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
                    Your reporting workspace is ready. Report summaries will appear
                    here when reporting data is available.
                  </p>
                </div>
                <div className="relative mx-auto grid h-36 w-36 place-items-center rounded-full bg-gradient-to-br from-blue-50 to-blue-100 text-blue-700 sm:h-44 sm:w-44">
                  <div className="absolute inset-3 rounded-full border border-blue-200/80" />
                  <TrendingUp size={52} strokeWidth={1.5} aria-hidden="true" />
                </div>
              </div>
              <div className="border-t border-slate-100 bg-gradient-to-r from-slate-50 to-blue-50/60 px-6 py-4 text-xs text-slate-500 sm:px-10">
                MING LED · Reports
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
