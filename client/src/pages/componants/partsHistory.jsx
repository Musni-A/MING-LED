import { useEffect, useMemo, useRef, useState } from "react";
import { useLoaderData } from "react-router-dom";
import toast from "react-hot-toast";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  Undo2,
} from "lucide-react";

import {
  deletePartsMovement,
  getDeletedPartsMovements,
  getPartsHistory,
  getPartsHistoryByDate,
  restorePartsMovement,
} from "../../api/partsHistory";
import { todayInSriLanka } from "../commonFun/todayInSriLanka";
import StockDialog from "./StockDialog";

const MotionArticle = motion.article;

const number = new Intl.NumberFormat("en-LK");

const money = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  maximumFractionDigits: 2,
});

const dateLabel = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});

const deletionTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Colombo",
});

const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl " +
  "border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 " +
  "transition-colors hover:bg-slate-50 focus-visible:outline " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-40";

const panel = "rounded-2xl border border-slate-200 bg-white";

function quantityOf(value) {
  const quantity = Number(value);
  return Number.isFinite(quantity) ? quantity : 0;
}

function HistoryCard({ record, index, open, onToggle, reduceMotion, onAction }) {
  const added = record.arithType === "add";
  const deleted = Boolean(record.deletedAt);
  const Icon = added ? Plus : Minus;

  const tone = added
    ? "bg-emerald-50 text-emerald-800"
    : "bg-rose-50 text-rose-800";

  const quantityColor = added ? "text-emerald-800" : "text-rose-800";
  const sign = added ? "+" : "−";

  return (
    <MotionArticle
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0 : 0.22,
        delay: reduceMotion ? 0 : Math.min(index, 5) * 0.035,
        ease: "easeOut",
      }}
      className={`${panel} overflow-hidden`}
    >
      <div className="flex items-center">
        <h3 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`parts-movement-${record.id}`}
            onClick={onToggle}
            className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto]
              items-center gap-x-3 gap-y-2 px-4 py-4 text-left
              transition-colors hover:bg-slate-50 focus-visible:outline
              focus-visible:outline-2 focus-visible:-outline-offset-2
              focus-visible:outline-blue-600
              sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4 sm:px-5"
          >
            <span className={`grid h-10 w-10 place-items-center rounded-xl ${tone}`}>
              <Icon size={19} aria-hidden="true" />
            </span>

            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="break-words text-lg font-semibold leading-tight text-[#122738]">
                  {record.watts || "Watt variant"}
                </span>

                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>
                  {added ? "Added" : "Removed"}
                </span>
              </span>

              <span className="mt-1 block break-words text-sm font-normal text-slate-600">
                {record.typeName || "Unspecified product type"}
              </span>
              {deleted && (
                <span className="mt-1 block text-xs font-normal text-slate-600">
                  {dateLabel.format(new Date(record.date))}
                  <span className="mt-1 block">Deleted {deletionTime.format(new Date(record.deletedAt))}</span>
                </span>
              )}
            </span>

            <span className="col-start-2 row-start-2 sm:col-start-3 sm:row-start-1 sm:text-right">
              <span className={`block text-sm font-semibold tabular-nums ${quantityColor}`}>
                {sign}{number.format(Math.abs(record.units))} {record.units === 1 ? "component" : "components"}
              </span>

              <span className="mt-0.5 block text-xs font-normal text-slate-500">
                {number.format(record.parts.length)} {record.parts.length === 1 ? "part line" : "part lines"}
              </span>
            </span>

            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{ rotate: open && !reduceMotion ? 180 : 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.18 }}
              className="col-start-3 row-start-1 text-slate-500 sm:col-start-4"
            >
              <ChevronDown
                size={18}
                className={open && reduceMotion ? "rotate-180" : undefined}
              />
            </motion.span>
          </button>
        </h3>
        {onAction && record._id && (
          <button
            type="button"
            className={`mr-3 inline-flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold sm:mr-5 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${deleted
              ? "text-blue-800 hover:bg-blue-50" : "text-rose-700 hover:bg-rose-50"}`}
            aria-label={`${deleted ? "Undo deletion of" : "Delete"} ${added ? "addition" : "removal"} for ${record.watts} ${record.typeName} on ${record.date}`}
            onClick={() => onAction(record, deleted)}
          >
            {deleted ? <Undo2 size={16} aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
            {deleted ? "Undo" : "Delete"}
          </button>
        )}
      </div>

      <div id={`parts-movement-${record.id}`}>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="details"
              initial={reduceMotion ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduceMotion ? { opacity: 1 } : { height: 0, opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-4 sm:px-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#122738]">
                    {added ? "Components added" : "Components removed"}
                  </h4>

                  {record.price !== "" &&
                    record.price != null &&
                    Number.isFinite(Number(record.price)) && (
                      <p className="text-xs text-slate-600">
                        Recorded price{" "}
                        <strong className="text-slate-900">
                          {money.format(Number(record.price))}
                        </strong>
                      </p>
                    )}
                </div>

                {record.parts.length ? (
                  <dl className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {record.parts.map((part, partIndex) => (
                      <div
                        key={`${part.partsName}-${partIndex}`}
                        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5"
                      >
                        <dt className="min-w-0 break-words text-sm text-slate-700">
                          {part.partsName || part.name || `Part ${partIndex + 1}`}
                        </dt>

                        <dd className={`text-sm font-semibold tabular-nums ${quantityColor}`}>
                          {number.format(quantityOf(part.quantity))} {part.quantity === 1 ? "unit" : "units"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-slate-600">
                    There are no component quantities for this movement.
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionArticle>
  );
}

export default function PartsHistoryViewer({ setPartsHistoryViewerOpen }) {
  const isAdmin = useLoaderData().jobRole === "Admin";
  const [deleted, setDeleted] = useState(false);
  const [target, setTarget] = useState(null);
  const [lastDeleted, setLastDeleted] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const saving = useRef(false);
  const [selectedDate, setSelectedDate] = useState(todayInSriLanka);
  const [availableDates, setAvailableDates] = useState([]);
  const [history, setHistory] = useState([]);
  const [filter, setFilter] = useState("all");
  const [expandedId, setExpandedId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [datesError, setDatesError] = useState("");

  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (deleted) return;
    let active = true;

    async function loadDates() {
      setDatesError("");

      try {
        const { data } = await getPartsHistory();

        if (!data?.success) {
          throw new Error("Could not load the list of recorded dates.");
        }

        const dates = (data.dates ?? [])
          .map((date) => String(date).slice(0, 10))
          .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));

        if (active) setAvailableDates([...new Set(dates)].sort());
      } catch {
        if (active) {
          setDatesError("Recorded dates are unavailable. You can still pick a date.");
        }
      }
    }

    loadDates();
    return () => {
      active = false;
    };
  }, [refreshKey, deleted]);

  useEffect(() => {
    if (!selectedDate) return;

    let active = true;

    async function loadHistory() {
      setLoading(true);
      setError("");

      try {
        const { data } = deleted
          ? await getDeletedPartsMovements()
          : await getPartsHistoryByDate(selectedDate);

        if (!data?.success) {
          throw new Error(data?.message || data?.Msg || "Could not load parts history.");
        }

        if (active) setHistory(data.data?.partsOfWatts ?? []);
      } catch (err) {
        if (active) {
          setHistory([]);
          setError(
            err?.response?.data?.message ||
              err?.response?.data?.Msg ||
              err?.message ||
              "Could not load parts history."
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
  }, [selectedDate, refreshKey, deleted]);

  const records = useMemo(
    () =>
      history.map((record, index) => {
        const parts = record.parts ?? [];

        return {
          ...record,
          id: record._id ?? `${selectedDate}-${index}`,
          date: record.date?.slice(0, 10) ?? selectedDate,
          parts,
          units: parts.reduce((total, part) => total + quantityOf(part.quantity), 0),
        };
      }),
    [history, selectedDate]
  );

  const filtered = useMemo(
    () => records.filter((record) => filter === "all" || record.arithType === filter),
    [records, filter]
  );

  const summary = useMemo(() => {
    const result = { partLines: 0, added: 0, removed: 0 };

    for (const record of filtered) {
      result.partLines += record.parts.length;
      if (record.arithType === "add") result.added += record.units;
      if (record.arithType === "subtract") result.removed += record.units;
    }

    return result;
  }, [filtered]);

  const addedCount = records.filter((record) => record.arithType === "add").length;
  const removedCount = records.filter((record) => record.arithType === "subtract").length;

  const previousDate = [...availableDates].reverse().find((date) => date < selectedDate);
  const nextDate = availableDates.find((date) => date > selectedDate);
  const ready = !loading && !error;

  function changeDate(date) {
    if (!date || date === selectedDate) return;

    setLoading(true);
    setError("");
    setExpandedId(null);
    setFilter("all");
    setSelectedDate(date);
  }

  function refresh() {
    setLoading(true);
    setError("");
    setExpandedId(null);
    setRefreshKey((key) => key + 1);
  }

  function openAction(record, restore) {
    setActionError("");
    const removesStock = restore ? record.arithType === "subtract" : record.arithType === "add";
    setTarget({ record, restore, removesStock });
  }

  async function confirmAction() {
    if (!target || saving.current) return;
    saving.current = true;
    setBusy(true);
    setActionError("");
    const { record, restore } = target;
    try {
      if (restore) {
        await restorePartsMovement(record.id);
        if (lastDeleted?.id === record.id) setLastDeleted(null);
        setSelectedDate(record.date);
        setFilter("all");
        setDeleted(false);
        toast.success("Parts movement restored and stock updated.");
      } else {
        const { data } = await deletePartsMovement(record.id, record.revision);
        setLastDeleted({ ...record, id: data.deletionId });
      }
      setTarget(null);
      refresh();
    } catch (err) {
      setActionError(err?.response?.data?.message || "Could not update this movement. Refresh history and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="min-h-full min-w-0 bg-[#f4f8fc] p-3 text-slate-900 sm:p-5 lg:p-7">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <button
              type="button"
              data-mobile-back
              onClick={() => setPartsHistoryViewerOpen(false)}
              className="mb-2 inline-flex min-h-10 items-center gap-2 rounded-lg
                text-sm font-semibold text-slate-600 hover:text-blue-800
                focus-visible:outline-blue-600"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back to inventory
            </button>

            <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
              {deleted ? "Deleted parts movements" : "Parts history"}
            </h2>

            <p className="mt-1 text-sm text-slate-600">
              {deleted ? "All dates, most recently deleted first." : dateLabel.format(new Date(selectedDate))}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {/* {isAdmin && (
              <button
                type="button"
                className={button}
                onClick={() => {
                  setFilter("all");
                  setDeleted(!deleted);
                  refresh();
                }}
              >
                {deleted ? <ArrowLeft size={16} aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                {deleted ? "Active history" : "Deleted movements"}
              </button>
            )} */}
            <button type="button" className={button} onClick={refresh} disabled={loading}>
              <RefreshCw
                size={16}
                aria-hidden="true"
                className={loading && !reduceMotion ? "animate-spin" : undefined}
              />
              Refresh
            </button>
          </div>
        </header>

        {isAdmin && !deleted && lastDeleted?.date === selectedDate && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-950">
            <p role="status">
              {lastDeleted.watts} {lastDeleted.typeName} {lastDeleted.arithType === "add" ? "addition" : "removal"} deleted. Stock updated.
            </p>
            <button type="button" className={button} onClick={() => openAction(lastDeleted, true)}>
              <Undo2 size={16} aria-hidden="true" /> Undo
            </button>
          </div>
        )}

        <section
          aria-label="History filters"
          className={`${panel} flex flex-wrap items-end justify-between gap-4 p-4`}
        >
          <div className="min-w-0" hidden={deleted}>
            <label htmlFor="parts-history-date" className="mb-1.5 block text-xs font-semibold text-slate-600">
              Movement date
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous recorded date"
                className={`${button} w-11 shrink-0 px-0`}
                disabled={!previousDate}
                onClick={() => changeDate(previousDate)}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>

              <input
                id="parts-history-date"
                type="date"
                value={selectedDate}
                onChange={(event) => changeDate(event.target.value)}
                className="min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white
                  px-2 text-sm text-slate-900 outline-none focus:border-blue-600
                  focus:ring-2 focus:ring-blue-100 sm:px-3"
              />

              <button
                type="button"
                aria-label="Next recorded date"
                className={`${button} w-11 shrink-0 px-0`}
                disabled={!nextDate}
                onClick={() => changeDate(nextDate)}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>

            {datesError && (
              <p role="status" className="mt-2 text-xs text-slate-600">
                {datesError}
              </p>
            )}
          </div>

          <div role="group" aria-label="Movement type" className="flex flex-wrap gap-1.5">
            {[
              ["all", "All", records.length],
              ["add", "Added", addedCount],
              ["subtract", "Removed", removedCount],
            ].map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value);
                  setExpandedId(null);
                }}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border
                  px-3 text-sm font-semibold transition-colors focus-visible:outline-blue-600 ${
                    filter === value
                      ? "border-blue-700 bg-gradient-to-r from-[#122738] to-[#2563eb] text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
              >
                {label}
                {ready && <span className="tabular-nums">({count})</span>}
              </button>
            ))}
          </div>
        </section>

        {loading ? (
          <div role="status" className={`${panel} flex items-center justify-center gap-2 p-12 text-sm text-slate-600`}>
            <LoaderCircle
              size={18}
              aria-hidden="true"
              className={reduceMotion ? undefined : "animate-spin"}
            />
            Loading parts history…
          </div>
        ) : error ? (
          <div role="alert" className={`${panel} space-y-3 p-8 text-center`}>
            <p className="text-sm text-rose-800">{error}</p>
            <button type="button" className={button} onClick={refresh}>
              Try again
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className={`${panel} p-8 text-center`}>
            <Package size={26} className="mx-auto mb-3 text-slate-400" aria-hidden="true" />
            <p className="font-semibold text-[#122738]">
              {deleted ? "No matching deleted movements" : "No matching movements"}
            </p>
            {!deleted && <p className="mt-1 text-sm text-slate-600">Choose another date or movement type.</p>}
          </div>
        ) : (
          <>
            <dl aria-label="Summary for matching movements" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                [deleted ? "Deleted movements" : "Movements", filtered.length, "text-[#122738]"],
                ["Part lines", summary.partLines, "text-[#122738]"],
                ["Components added", summary.added, "text-emerald-800"],
                ["Components removed", summary.removed, "text-rose-800"],
              ].map(([label, value, color]) => (
                <div key={label} className={`${panel} min-w-0 p-4`}>
                  <dt className="text-xs font-semibold text-slate-600">{label}</dt>
                  <dd className={`mt-2 text-2xl font-semibold tabular-nums ${color}`}>
                    {number.format(value)}
                  </dd>
                </div>
              ))}
            </dl>

            <section aria-label="Parts movements" className="space-y-3">
              {filtered.map((record, index) => (
                <HistoryCard
                  key={record.id}
                  record={record}
                  index={index}
                  open={expandedId === record.id}
                  onToggle={() =>
                    setExpandedId((current) => (current === record.id ? null : record.id))
                  }
                  reduceMotion={reduceMotion}
                  onAction={isAdmin ? openAction : undefined}
                />
              ))}
            </section>
          </>
        )}
      </div>
      {target && isAdmin && (
        <StockDialog
          title={target.restore ? "Undo deletion?" : "Delete parts movement?"}
          busy={busy}
          onClose={() => setTarget(null)}
        >
          <div className="space-y-4 p-5 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              {target.record.watts} {target.record.typeName} · {dateLabel.format(new Date(target.record.date))}
            </p>
            <p>
              {target.restore
                ? "This restores the entire deleted movement."
                : `This deletes all ${target.record.arithType === "add" ? "additions" : "removals"} grouped on this card.`}{" "}
              {target.removesStock ? "These quantities will be removed from stock." : "These quantities will be added back to stock."}
            </p>
            <dl className="divide-y divide-slate-200 rounded-xl bg-slate-50 px-3">
              {target.record.parts.map((part, index) => (
                <div key={part._id ?? index} className="flex justify-between gap-3 py-2">
                  <dt className="min-w-0 break-words">{part.partsName}</dt>
                  <dd className="font-semibold tabular-nums">
                    {target.removesStock ? "−" : "+"}{number.format(part.quantity)}
                  </dd>
                </div>
              ))}
            </dl>
            {!target.restore && <p>You can undo this from Deleted movements.</p>}
            {actionError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{actionError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={button} disabled={busy} onClick={() => setTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={`min-h-11 rounded-xl px-4 font-semibold text-white disabled:opacity-50 ${target.restore
                  ? "bg-blue-700 hover:bg-blue-800" : "bg-rose-700 hover:bg-rose-800"}`}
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
