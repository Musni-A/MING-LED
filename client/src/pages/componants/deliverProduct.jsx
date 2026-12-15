import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Package,
  RefreshCcw,
  Search,
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { fetchFinishingGoodsHistoryData } from "../commonFun/fetchData";

const PAGE_SIZE = 15;

const money = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  maximumFractionDigits: 2,
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Colombo",
});

const button =
  "history-button inline-flex min-h-11 items-center justify-center gap-2 " +
  "rounded-xl px-4 text-sm font-semibold focus-visible:outline-blue-600 " +
  "disabled:cursor-not-allowed disabled:opacity-45";

const secondaryButton =
  `${button} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

const primaryButton =
  `${button} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white hover:from-[#183a4d] hover:to-[#1d4ed8]`;

const input =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const cell = "border-b border-slate-100 px-4 py-3";
const heading =
  "sticky top-0 z-10 border-b border-slate-200 bg-slate-50 px-4 py-3 " +
  "text-left text-xs font-semibold text-slate-600";

const styles = `
  @keyframes ming-history-rise {
    from { opacity: 0; transform: translateY(8px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @keyframes ming-history-fade {
    from { opacity: 0; }
    to   { opacity: 1; }
  }

  .ming-history .history-row:hover > td {
    background-color: #f0f7fb;
  }

  @media (prefers-reduced-motion: no-preference) {
    .ming-history .history-card {
      animation: ming-history-rise 300ms cubic-bezier(.2,.75,.25,1) backwards;
      animation-delay: var(--delay, 0ms);
    }

    .ming-history .history-row {
      animation: ming-history-fade 180ms ease-out backwards;
      animation-delay: var(--delay, 0ms);
    }

    .ming-history .history-button {
      transition: transform 130ms ease, background-color 150ms ease;
    }

    .ming-history .history-button:enabled:active {
      transform: scale(.97);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ming-history .animate-spin { animation: none; }
  }
`;

function variantKey(product) {
  // A 9W bulb and a 9W panel must have separate columns.
  return JSON.stringify([
    String(product.typeName ?? ""),
    String(product.watts ?? ""),
  ]);
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date);
}

function numeric(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function csvCell(value) {
  if (typeof value === "number") return String(value);

  let text = String(value ?? "");

  // Keep spreadsheet applications from evaluating user-entered text.
  if (/^\s*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export default function WideTableComponent({
  setShowDeliveryHistory,
  showDeliveryHistory,
}) {
  const visible = showDeliveryHistory !== "hidden";

  const [history, setHistory] = useState([]);
  const [lightWatts, setLightWatts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [movement, setMovement] = useState("sale");
  const [distributor, setDistributor] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Refresh when opening history so newly saved movements are included.
  useEffect(() => {
    if (!visible) return;

    let active = true;

    async function loadHistory() {
      setLoading(true);
      setLoadError("");

      try {
        await fetchFinishingGoodsHistoryData(
          (data) => {
            if (active) setLightWatts(data);
          },
          toast,
          (data) => {
            if (active) setHistory(data);
          }
        );
      } catch (error) {
        if (active) {
          setLoadError(
            error?.response?.data?.message ||
              error?.message ||
              "Could not load movement history."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadHistory();

    return () => {
      active = false;
    };
  }, [visible, refreshKey]);

  const records = useMemo(() => {
    return history.map((row) => {
      const quantities = new Map();
      let units = 0;
      let value = 0;

      for (const product of row.products ?? []) {
        if (product.watts === "All watts") continue;

        const key = variantKey(product);
        const quantity = numeric(product.quantity);

        quantities.set(key, (quantities.get(key) ?? 0) + quantity);
        units += quantity;
        value += quantity * numeric(product.price);
      }

      return {
        id: row._id,
        invoice: String(row.invoiceNumber ?? ""),
        distributor: String(row.distributor ?? ""),
        reason: String(row.reason ?? ""),
        movement: row.arithType,
        date: formatDate(row.createdAt),
        quantities,
        units,
        value,
      };
    });
  }, [history]);

  const columns = useMemo(() => {
    const variants = new Map();

    function addVariant(product) {
      if (!product.watts || product.watts === "All watts") return;

      const key = variantKey(product);
      if (!variants.has(key)) {
        variants.set(key, {
          key,
          watts: product.watts,
          typeName: product.typeName || "",
        });
      }
    }

    lightWatts.forEach(addVariant);

    // Keep older products visible even if removed from today's catalog.
    for (const row of history) {
      for (const product of row.products ?? []) addVariant(product);
    }

    return Array.from(variants.values());
  }, [lightWatts, history]);

  const distributors = useMemo(() => {
    const names = records
      .filter((row) => row.movement === "sale" && row.distributor)
      .map((row) => row.distributor);

    return [...new Set(names)].sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return records.filter((row) => {
      if (row.movement !== movement) return false;

      if (movement === "sale" && distributor && row.distributor !== distributor) {
        return false;
      }

      if (!query) return true;

      const searchable =
        movement === "sale"
          ? [row.invoice, row.distributor, row.date, row.reason]
          : [row.date, row.reason];

      return searchable.some((value) => value.toLowerCase().includes(query));
    });
  }, [records, movement, distributor, search]);

  const summary = useMemo(() => {
    return filtered.reduce(
      (result, row) => {
        result.units += row.units;
        result.value += row.value;
        return result;
      },
      { units: 0, value: 0 }
    );
  }, [filtered]);

  const isSale = movement === "sale";
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);
  const ready = !loading && !loadError;
  const hasFilters = Boolean(search || distributor);

  function changeMovement(next) {
    setMovement(next);
    setDistributor("");
    setSearch("");
    setPage(1);
  }

  function clearFilters() {
    setDistributor("");
    setSearch("");
    setPage(1);
  }

  function exportCSV() {
    if (!ready || !filtered.length) return;

    const headers = [
      "Invoice number",
      "Distributor",
      "Movement",
      "Date",
      "Reason",
      ...columns.map((column) =>
        [column.watts, column.typeName].filter(Boolean).join(" - ")
      ),
      "Total units",
      "Total value (LKR)",
    ];

    const rows = filtered.map((row) => [
      row.invoice,
      row.distributor,
      row.movement,
      row.date,
      row.reason,
      ...columns.map((column) => row.quantities.get(column.key) ?? 0),
      row.units,
      Number(row.value.toFixed(2)),
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${movement}-history-${new Date().toISOString().slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!visible) return null;

  return (
    <main className="ming-history min-h-full min-w-0 bg-[#f4f8fc] p-3 text-slate-900 sm:p-5 lg:p-8">
      <style>{styles}</style>
      <Toaster position="top-right" />

      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* Page header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => setShowDeliveryHistory("hidden")}
              className="mb-2 inline-flex min-h-9 items-center gap-1.5 rounded-md text-sm font-medium text-slate-600 hover:text-blue-800 focus-visible:outline-blue-600"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back to inventory
            </button>

            <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
              Movement history
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondaryButton}
              disabled={loading}
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              <RefreshCcw
                size={16}
                aria-hidden="true"
                className={loading ? "animate-spin" : ""}
              />
              {loading ? "Loading…" : "Refresh"}
            </button>

            <button
              type="button"
              className={primaryButton}
              disabled={!ready || filtered.length === 0}
              onClick={exportCSV}
              title="Export all records matching the current filters"
            >
              <Download size={16} aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </header>

        {/* Summary for the current filters */}
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {[
            [isSale ? "Sale records" : "Restock records", filtered.length],
            [isSale ? "Units delivered" : "Units received", summary.units],
            ["Movement value", money.format(summary.value)],
          ].map(([label, value], index) => (
            <div
              key={index}
              style={{ "--delay": `${index * 45}ms` }}
              className={`history-card min-w-0 rounded-2xl border border-slate-200
                bg-white p-4 sm:p-5 ${index === 2 ? "col-span-2 lg:col-span-1" : ""}`}
            >
              <dt className="text-xs font-semibold text-slate-600">{label}</dt>
              <dd className="mt-2 break-words text-xl font-semibold tracking-tight text-[#122738] tabular-nums sm:text-2xl">
                {ready ? value : "—"}
              </dd>
            </div>
          ))}
        </dl>

        <section
          aria-label="Movement records"
          aria-busy={loading}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
        >
          {/* Filter bar */}
          <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 p-4">
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                Movement
              </span>
              <div
                role="group"
                aria-label="Movement type"
                className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1"
              >
                {[
                  ["sale", "Sales"],
                  ["restock", "Restocks"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={movement === value}
                    onClick={() => {
                      if (movement !== value) changeMovement(value);
                    }}
                    className={`history-button min-h-9 rounded-lg px-4 text-sm font-semibold
                      focus-visible:outline-blue-600 ${
                        movement === value
                          ? "bg-gradient-to-r from-[#122738] to-[#2563eb] text-white"
                          : "text-slate-600 hover:bg-slate-200"
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <label className="min-w-0 basis-full sm:min-w-48 sm:flex-1">
              <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                Search records
              </span>
              <span className="relative block">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={search}
                  placeholder={isSale ? "Invoice, distributor, date or reason" : "Date or reason"}
                  className={`${input} pl-10`}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </span>
            </label>

            {isSale && (
              <label className="w-full sm:w-48">
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Distributor
                </span>
                <select
                  value={distributor}
                  className={input}
                  onChange={(event) => {
                    setDistributor(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All distributors</option>
                  {distributors.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {loading ? (
            <p role="status" className="py-14 text-center text-sm text-slate-600">
              Loading movement records…
            </p>
          ) : loadError ? (
            <div role="alert" className="space-y-3 p-8 text-center">
              <p className="text-sm text-rose-700">{loadError}</p>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => setRefreshKey((key) => key + 1)}
              >
                Try again
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <Package className="mx-auto mb-3 text-slate-400" size={28} aria-hidden="true" />
              <p className="font-semibold text-[#122738]">
                No {isSale ? "sale" : "restock"} records found
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-2 rounded text-sm font-semibold text-blue-700 underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* The first column stays visible while the watt columns scroll. */}
              <div
                role="region"
                aria-label="Movement table, scroll to view more product columns"
                tabIndex={0}
                className="max-h-[65dvh] overflow-auto focus-visible:outline-blue-600"
              >
                <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
                  <caption className="sr-only">
                    {isSale ? "Sale" : "Restock"} quantities by wattage and product type
                  </caption>

                  <thead>
                    <tr>
                      <th scope="col" className={`${heading} left-0 z-20 border-r`}>
                        {isSale ? "Invoice number" : "Date"}
                      </th>

                      {isSale && (
                        <>
                          <th scope="col" className={heading}>Distributor</th>
                          <th scope="col" className={heading}>Date</th>
                        </>
                      )}

                      {columns.map((column) => (
                        <th
                          key={column.key}
                          scope="col"
                          className={`${heading} min-w-24 text-center`}
                        >
                          <span className="block text-sm font-bold text-[#122738]">
                            {column.watts}
                          </span>
                          <span className="mt-0.5 block font-normal text-slate-500">
                            {column.typeName}
                          </span>
                        </th>
                      ))}

                      <th scope="col" className={`${heading} text-right`}>
                        Total value (LKR)
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {pageRows.map((row, index) => (
                      <tr
                        key={row.id ?? `${row.movement}-${start + index}`}
                        className="history-row"
                        style={{ "--delay": `${Math.min(index, 5) * 15}ms` }}
                      >
                        <td className={`${cell} sticky left-0 z-[1] whitespace-nowrap border-r border-slate-200 bg-white font-semibold text-[#122738]`}>
                          {isSale ? row.invoice || "—" : row.date || "—"}
                          {row.reason && (
                            <span className="mt-1 block max-w-44 whitespace-normal break-words text-xs font-normal text-slate-600">
                              {row.reason}
                            </span>
                          )}
                        </td>

                        {isSale && (
                          <>
                            <td className={`${cell} whitespace-nowrap text-slate-700`}>
                              {row.distributor || "—"}
                            </td>
                            <td className={`${cell} whitespace-nowrap text-slate-600`}>
                              {row.date || "—"}
                            </td>
                          </>
                        )}

                        {columns.map((column) => {
                          const quantity = row.quantities.get(column.key) ?? 0;

                          return (
                            <td key={column.key} className={`${cell} text-center tabular-nums`}>
                              {quantity !== 0 ? (
                                <span
                                  className={`inline-block min-w-9 rounded-lg px-2 py-1
                                    text-xs font-semibold ${
                                      isSale
                                        ? "bg-blue-50 text-blue-800"
                                        : "bg-emerald-50 text-emerald-800"
                                    }`}
                                >
                                  {quantity}
                                </span>
                              ) : (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">—</span>
                                  <span className="sr-only">0</span>
                                </>
                              )}
                            </td>
                          );
                        })}

                        <td className={`${cell} whitespace-nowrap text-right font-semibold text-[#122738] tabular-nums`}>
                          {money.format(row.value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                <p className="text-xs text-slate-600">
                  {start + 1}–{start + pageRows.length} of {filtered.length} records
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={secondaryButton}
                    aria-label="Previous page"
                    disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>

                  <span className="text-xs font-medium text-slate-600">
                    Page {currentPage} of {totalPages}
                  </span>

                  <button
                    type="button"
                    className={secondaryButton}
                    aria-label="Next page"
                    disabled={currentPage === totalPages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
