import { useEffect, useMemo, useRef, useState } from "react";
import { useLoaderData } from "react-router-dom";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Package,
  RefreshCcw,
  Search,
  Trash2,
  Undo2,
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { deleteMovement, restoreMovement } from "../../api/finishingGoodsHistory";
import { fetchFinishingGoodsHistoryData } from "../commonFun/fetchData";
import StockDialog from "./StockDialog";
import { androidAction, androidApp } from "../../mobile";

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

const deletionTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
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
  const isAdmin = useLoaderData().jobRole === "Admin";
  const [deleted, setDeleted] = useState(false);
  const [target, setTarget] = useState(null);
  const [lastDeleted, setLastDeleted] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const saving = useRef(false);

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
          },
          deleted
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
  }, [visible, refreshKey, deleted]);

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
        revision: row.revision,
        deletedAt: row.deletedAt && deletionTime.format(new Date(row.deletedAt)),
        invoice: String(row.invoiceNumber ?? ""),
        distributor: String(row.distributor ?? ""),
        reason: String(row.reason ?? ""),
        movement: row.arithType,
        date: formatDate(row.businessDay ?? row.createdAt ?? row.date),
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

  function openAction(row, restore) {
    setActionError("");
    const removesStock = restore ? row.movement === "sale" : row.movement === "restock";
    setTarget({ row, restore, removesStock });
  }

  async function confirmAction() {
    if (saving.current || !target) return;
    saving.current = true;
    setBusy(true);
    setActionError("");
    const { row, restore } = target;
    try {
      if (restore) {
        await restoreMovement(row.id);
        setDeleted(false);
        if (lastDeleted?.id === row.id) setLastDeleted(null);
        toast.success("Movement restored and stock updated.");
      } else {
        const { data } = await deleteMovement(row.id, row.revision);
        setLastDeleted({ ...row, id: data.data.deletionId });
      }
      setTarget(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setActionError(error?.response?.data?.message || "Could not update this movement. Refresh history and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function exportCSV() {
    if (deleted || !ready || !filtered.length) return;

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

    const filename = `${movement}-history-${new Date().toISOString().slice(0, 10)}.csv`;
    if (androidApp) {
      androidAction("csv", { filename, csv })
        .then((saved) => { if (saved) toast.success("CSV saved."); })
        .catch((error) => toast.error(error.message));
      return;
    }
    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;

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

      <div className="mx-auto max-w-7xl space-y-5">
        {/* Page header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <button
              type="button"
              data-mobile-back
              onClick={() => setShowDeliveryHistory("hidden")}
              className="mb-2 inline-flex min-h-9 items-center gap-1.5 rounded-md text-sm font-medium text-slate-600 hover:text-blue-800 focus-visible:outline-blue-600"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back to inventory
            </button>

            <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
              {deleted ? "Deleted movements" : "Movement history"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {deleted
                ? "Undo a deletion to restore the movement and update stock."
                : isSale
                  ? "Sales are grouped by date, distributor and invoice number."
                  : "Each row includes all restocks for that day."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {/* {isAdmin && (
              <button
                type="button"
                className={secondaryButton}
                onClick={() => {
                  clearFilters();
                  setHistory([]);
                  setDeleted(!deleted);
                }}
              >
                {deleted ? <ArrowLeft size={16} aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                {deleted ? "Active history" : "Deleted movements"}
              </button>
            )} */}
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

            {!deleted && (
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
            )}
          </div>
        </header>

        {isAdmin && !deleted && lastDeleted?.movement === movement && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-950">
            <p role="status">
              {isSale ? `Sale ${lastDeleted.invoice}` : "Restock"} for {lastDeleted.date} deleted. Stock updated.
            </p>
            <button type="button" className={secondaryButton} onClick={() => openAction(lastDeleted, true)}>
              <Undo2 size={16} aria-hidden="true" /> Undo
            </button>
          </div>
        )}

        {/* Summary for the current filters */}
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {[
            [deleted ? "Deleted records" : isSale ? "Sale records" : "Restock days", filtered.length],
            [deleted ? "Units in deleted records" : isSale ? "Units delivered" : "Units received", summary.units],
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
                            <span className="mt-1 block max-w-44 whitespace-pre-line break-words text-xs font-normal text-slate-600">
                              {row.reason}
                            </span>
                          )}
                          {row.deletedAt && (
                            <span className="mt-1 block whitespace-normal text-xs font-normal text-slate-600">
                              Deleted {row.deletedAt}
                            </span>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              aria-label={`${deleted ? "Undo deletion of" : "Delete"} ${row.movement} ${row.invoice} ${row.distributor} ${row.date}`}
                              className={`history-button mt-1 flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold ${deleted
                                ? "text-blue-800 hover:bg-blue-100" : "text-rose-700 hover:bg-rose-50"}`}
                              onClick={() => openAction(row, deleted)}
                            >
                              {deleted ? <Undo2 size={15} aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
                              {deleted ? "Undo" : "Delete"}
                            </button>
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
      {target && isAdmin && (
        <StockDialog
          title={target.restore ? "Undo deletion?" : `Delete ${target.row.movement}?`}
          busy={busy}
          onClose={() => setTarget(null)}
        >
          <div className="space-y-4 p-5 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              {isSale ? `Invoice ${target.row.invoice} · ${target.row.distributor} · ` : "Restocks · "}
              {target.row.date}
            </p>
            <p>
              {target.restore
                ? "This restores the entire deleted row."
                : isSale
                  ? "This deletes all sales grouped under this invoice, distributor and date."
                  : "This deletes all restocks in this day’s row."}{" "}
              {target.removesStock
                ? `It removes ${target.row.units} units from stock.`
                : `It adds ${target.row.units} units back to stock.`}
            </p>
            <ul className="divide-y divide-slate-200 rounded-xl bg-slate-50 px-3">
              {columns.filter((column) => target.row.quantities.has(column.key)).map((column) => (
                <li key={column.key} className="flex justify-between gap-3 py-2">
                  <span>{column.watts} {column.typeName}</span>
                  <strong className="tabular-nums">{target.row.quantities.get(column.key)}</strong>
                </li>
              ))}
            </ul>
            {!target.restore && <p>You can undo this from Deleted movements.</p>}
            {actionError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{actionError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={target.restore ? primaryButton : `${button} bg-rose-700 text-white hover:bg-rose-800`}
                disabled={busy}
                onClick={confirmAction}
              >
                {busy ? "Updating…" : target.restore ? "Restore movement" : "Delete movement"}
              </button>
            </div>
          </div>
        </StockDialog>
      )}
    </main>
  );
}
