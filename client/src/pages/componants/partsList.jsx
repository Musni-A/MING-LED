import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLoaderData } from "react-router-dom";
import {
  AlertTriangle,
  BookmarkPlus,
  Factory,
  History,
  LayoutGrid,
  LoaderCircle,
  Minus,
  Package,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

import LightTypeForm from "./lightTypeForm";
import LightWatts from "./lightWattsForm";
import UpdateForm from "./updateForm";
import { getLightType } from "../../api/lightTypeAPI";
import { deleteLightWatts, getLightWatts } from "../../api/lightAPI";

const money = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  maximumFractionDigits: 2,
});

const number = new Intl.NumberFormat("en-LK");

const STATUS = {
  good: {
    label: "Ready",
    badge: "bg-emerald-50 text-emerald-800",
    text: "text-emerald-800",
  },
  low: {
    label: "Low capacity",
    badge: "bg-amber-50 text-amber-800",
    text: "text-amber-800",
  },
  critical: {
    label: "Cannot produce",
    badge: "bg-rose-50 text-rose-800",
    text: "text-rose-800",
  },
};

const button =
  "parts-button inline-flex min-h-11 items-center justify-center gap-2 " +
  "rounded-xl px-3.5 text-sm font-semibold disabled:cursor-not-allowed " +
  "disabled:opacity-45";

const primary = `${button} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white hover:from-[#183a4d] hover:to-[#1d4ed8]`;
const secondary = `${button} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

const iconButton =
  "parts-button inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl " +
  "text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45";

const input =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const styles = `
  @keyframes ming-parts-rise {
    from { opacity: 0; transform: translateY(8px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @keyframes ming-parts-fade {
    from { opacity: 0; }
    to   { opacity: 1; }
  }

  @keyframes ming-parts-dialog {
    from { opacity: 0; transform: translateY(10px) scale(.99); }
    to   { opacity: 1; transform: translateY(0) scale(1); }
  }

  .ming-parts dialog::backdrop {
    background: rgb(2 6 23 / 60%);
  }

  .ming-parts button:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: no-preference) {
    .ming-parts .parts-card {
      animation: ming-parts-rise 260ms cubic-bezier(.2,.75,.25,1) backwards;
      animation-delay: var(--delay, 0ms);
    }

    .ming-parts .parts-row {
      animation: ming-parts-fade 180ms ease-out backwards;
    }

    .ming-parts dialog[open] {
      animation: ming-parts-dialog 200ms ease-out;
    }

    .ming-parts .parts-button {
      transition: transform 130ms ease, background-color 150ms ease;
    }

    .ming-parts .parts-button:enabled:active {
      transform: scale(.97);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ming-parts .animate-spin { animation: none; }
  }
`;

function quantity(value) {
  const result = Number(value);
  return Number.isFinite(result) ? Math.max(0, result) : 0;
}

function getLevel(capacity) {
  if (capacity === 0) return "critical";
  if (capacity < 10) return "low";
  return "good";
}

// Pair variant parts with recipe by partsName, falling back to index order.
function describeVariant(variant, recipe) {
  const stockParts = variant.parts ?? [];

  const parts = recipe.map((part, index) => {
    const matched =
      stockParts.find((item) => item?.partsName === part.partsName) ?? stockParts[index];
    const available = quantity(matched?.quantity);
    const required = quantity(part.quantity) || 1;

    return {
      name: part.partsName || `Part ${index + 1}`,
      available,
      required,
      possible: Math.floor(available / required),
    };
  });

  const capacity = parts.length
    ? parts.reduce((min, part) => Math.min(min, part.possible), Infinity)
    : 0;

  return {
    variant,
    parts,
    capacity,
    level: getLevel(capacity),
    value: capacity * quantity(variant.price),
    stock: stockParts.reduce((sum, part) => sum + quantity(part?.quantity), 0),
    limiting: parts
      .filter((part) => part.possible === capacity)
      .map((part) => part.name),
  };
}

function Modal({ title, onClose, busy = false, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    const previousOverflow = document.body.style.overflow;

    dialog.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1.5rem)]
        max-w-xl overflow-y-auto overscroll-contain rounded-2xl border-0
        bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div>
        {children}
      </div>
    </dialog>
  );
}

export default function PartsList({
  setPartsHistoryViewerOpen,
  partsHistoryViewerOpen,
}) {
  const account = useLoaderData();
  const isAdmin = account?.jobRole === "Admin";
  const [catalog, setCatalog] = useState({ types: [], variants: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const latestRequest = useRef(0);

  const [typeName, setTypeName] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("cards");

  const [showTypeForm, setTypeShowForm] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [movement, setMovement] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteLock = useRef(false);

  const fetchData = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    setLoadError("");

    try {
      const [typesResponse, wattsResponse] = await Promise.all([
        getLightType(),
        getLightWatts(),
      ]);

      if (request !== latestRequest.current) return;

      setCatalog({
        types: typesResponse.data,
        variants: wattsResponse.data,
      });
    } catch (error) {
      if (request !== latestRequest.current) return;

      setLoadError(
        error?.response?.data?.message ||
          error?.message ||
          "Could not load production data."
      );
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    return () => {
      latestRequest.current += 1;
    };
  }, [fetchData]);

  const selectedType =
    catalog.types.find((type) => type.typeName === typeName) ?? null;

  const variantsByType = useMemo(() => {
    const groups = new Map();

    for (const variant of catalog.variants) {
      if (!groups.has(variant.typeName)) groups.set(variant.typeName, []);
      groups.get(variant.typeName).push(variant);
    }

    return groups;
  }, [catalog.variants]);

  const selectedWatts = useMemo(
    () => variantsByType.get(typeName) ?? [],
    [variantsByType, typeName]
  );

  const rows = useMemo(() => {
    const recipe = selectedType?.parts ?? [];
    return selectedWatts.map((variant) => describeVariant(variant, recipe));
  }, [selectedType, selectedWatts]);

  const stats = useMemo(() => {
    const result = { stock: 0, capacity: 0, good: 0, low: 0, critical: 0 };

    for (const row of rows) {
      result.stock += row.stock;
      result.capacity += row.capacity;
      result[row.level] += 1;
    }

    return result;
  }, [rows]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return rows.filter(({ variant, level }) => {
      const matchesStatus = filter === "all" || level === filter;
      const matchesWatts = String(variant.watts ?? "").toLowerCase().includes(query);
      return matchesStatus && matchesWatts;
    });
  }, [rows, search, filter]);

  function handleTypeSelect(type) {
    setTypeName(type?.typeName ?? "");
    setSearch("");
    setFilter("all");
  }

  function openMovement(row, operation) {
    setMovement({ id: row.variant._id, watts: row.variant.watts, operation });
    setShowUpdateForm(true);
  }

  // UpdateForm receives the full selectedWatts array, so its index must
  // also come from that array, including when search or filters are active.
  const movementIndex = movement
    ? selectedWatts.findIndex((variant) => variant._id === movement.id)
    : -1;

  async function confirmDelete() {
    if (!deleteTarget || deleteLock.current) return;

    deleteLock.current = true;
    setDeleting(true);
    setDeleteError("");

    try {
      await deleteLightWatts(deleteTarget._id);
      setDeleteTarget(null);
      toast.success("Watts variant deleted.");
      await fetchData();
    } catch (error) {
      setDeleteError(
        error?.response?.data?.message ||
          error?.message ||
          "Could not delete this variant."
      );
    } finally {
      deleteLock.current = false;
      setDeleting(false);
    }
  }

  function stockActions(row, compact = false) {
    const label = `${row.variant.watts} ${selectedType?.typeName ?? ""}`;

    return (
      <div className={`flex items-center gap-2 ${compact ? "justify-end" : ""}`}>
        <button
          type="button"
          className={compact ? `${iconButton} bg-blue-50 text-blue-800` : `${primary} flex-1`}
          aria-label={`Add stock for ${label}`}
          title="Add stock"
          onClick={() => openMovement(row, "add")}
        >
          <Plus size={16} aria-hidden="true" />
          {!compact && "Add stock"}
        </button>

        <button
          type="button"
          className={compact ? iconButton : `${secondary} flex-1`}
          aria-label={`Remove stock for ${label}`}
          title={row.capacity === 0 ? "No complete units available" : "Remove stock"}
          disabled={row.capacity === 0}
          onClick={() => openMovement(row, "subtract")}
        >
          <Minus size={16} aria-hidden="true" />
          {!compact && "Remove"}
        </button>

        {compact && isAdmin && (
          <button
            type="button"
            className={`${iconButton} hover:bg-rose-50 hover:text-rose-700`}
            aria-label={`Delete ${label}`}
            title="Delete variant"
            onClick={() => {
              setDeleteError("");
              setDeleteTarget(row.variant);
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  if (partsHistoryViewerOpen === true) return null;

  return (
    <main className="ming-parts min-h-full min-w-full bg-[#f4f8fc] p-3 text-slate-900 sm:p-5 lg:p-8">
      <style>{styles}</style>

      <div className="mx-auto max-w-full space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
              Production dashboard
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              See how many lights the available parts can produce.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondary}
              onClick={() => setPartsHistoryViewerOpen(true)}
            >
              <History size={16} aria-hidden="true" />
              History
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  className={secondary}
                  disabled={loading || Boolean(loadError)}
                  onClick={() => setTypeShowForm(true)}
                >
                  <BookmarkPlus size={16} aria-hidden="true" />
                  New type
                </button>

                <button
                  type="button"
                  className={primary}
                  disabled={loading || Boolean(loadError) || !catalog.types.length}
                  onClick={() => setShowForm(true)}
                >
                  <Plus size={17} aria-hidden="true" />
                  New watts
                </button>
              </>
            )}
          </div>
        </header>

        {loading ? (
          <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-600">
            <LoaderCircle size={19} className="animate-spin" aria-hidden="true" />
            Loading production data…
          </div>
        ) : loadError ? (
          <div role="alert" className="space-y-3 rounded-2xl border border-rose-200 bg-white p-8 text-center">
            <p className="text-sm text-rose-700">{loadError}</p>
            <button type="button" className={secondary} onClick={fetchData}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <section aria-label="Production filters" className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="grid gap-3 md:grid-cols-3">
                <label>
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">
                    Product type
                  </span>
                  <select
                    className={input}
                    value={selectedType?.typeName ?? ""}
                    onChange={(event) =>
                      handleTypeSelect(
                        catalog.types.find((type) => type.typeName === event.target.value)
                      )
                    }
                  >
                    <option value="">Choose a product type</option>
                    {catalog.types.map((type) => (
                      <option key={type._id} value={type.typeName}>
                        {type.typeName} · {variantsByType.get(type.typeName)?.length ?? 0} variants
                      </option>
                    ))}
                  </select>
                </label>

                {selectedType && (
                  <>
                    <label>
                      <span className="mb-1.5 block text-sm font-medium text-slate-700">
                        Find wattage
                      </span>
                      <span className="relative block">
                        <Search
                          size={16}
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          type="search"
                          className={`${input} pl-10`}
                          placeholder="e.g. 9W"
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                        />
                      </span>
                    </label>

                    <label>
                      <span className="mb-1.5 block text-sm font-medium text-slate-700">
                        Production status
                      </span>
                      <select
                        className={input}
                        value={filter}
                        onChange={(event) => setFilter(event.target.value)}
                      >
                        <option value="all">All variants</option>
                        <option value="good">Ready · 10 or more units</option>
                        <option value="low">Low capacity · 1–9 units</option>
                        <option value="critical">Cannot produce · 0 units</option>
                      </select>
                    </label>
                  </>
                )}
              </div>
            </section>

            {!selectedType ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-14 text-center">
                <Factory size={30} className="mx-auto mb-3 text-slate-400" aria-hidden="true" />
                <p className="font-semibold text-[#122738]">
                  {catalog.types.length ? "Choose a product type to view its parts" : "No product types yet"}
                </p>
                {!catalog.types.length && isAdmin && (
                  <button
                    type="button"
                    className={`${primary} mt-4`}
                    onClick={() => setTypeShowForm(true)}
                  >
                    Create first type
                  </button>
                )}
              </div>
            ) : (
              <>
                <dl aria-label={`Production summary for ${typeName}`} className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                  {[
                    ["Watt variants", rows.length, "text-[#122738]"],
                    ["Parts in stock", stats.stock, "text-[#122738]"],
                    ["Buildable units", stats.capacity, "text-teal-800"],
                    ["Low capacity", stats.low, "text-amber-800"],
                    ["Cannot produce", stats.critical, "text-rose-800"],
                  ].map(([label, value, color], index) => (
                    <div
                      key={`${typeName}-${label}`}
                      style={{ "--delay": `${index * 30}ms` }}
                      className="parts-card rounded-2xl border border-slate-200 bg-white p-4"
                    >
                      <dt className="text-xs font-semibold text-slate-600">{label}</dt>
                      <dd className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${color}`}>
                        {number.format(value)}
                      </dd>
                    </div>
                  ))}
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-[#122738]">{typeName}</h3>
                    <p className="text-xs text-slate-600">
                      Showing {filtered.length} of {rows.length} variants
                    </p>
                  </div>

                  <div role="group" aria-label="Display mode" className="flex rounded-xl border border-slate-200 bg-white p-1">
                    {[
                      ["cards", "Cards", <LayoutGrid size={15} aria-hidden="true" />],
                      ["table", "Table", <Table2 size={15} aria-hidden="true" />],
                    ].map(([key, label, icon]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={view === key}
                        onClick={() => setView(key)}
                        className={`parts-button inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium ${
                          view === key ? "bg-gradient-to-r from-[#122738] to-[#2563eb] text-white" : "text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {icon}
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {filtered.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
                    <Package size={26} className="mx-auto mb-3 text-slate-400" aria-hidden="true" />
                    <p className="font-semibold">
                      {rows.length ? "No variants match these filters" : "No watt variants yet"}
                    </p>
                    {(rows.length > 0 || isAdmin) && (
                      <button
                        type="button"
                        className={`${secondary} mt-3`}
                        onClick={() => {
                          if (rows.length) {
                            setSearch("");
                            setFilter("all");
                          } else {
                            setShowForm(true);
                          }
                        }}
                      >
                        {rows.length ? "Clear filters" : "Add first variant"}
                      </button>
                    )}
                  </div>
                ) : view === "cards" ? (
                  <div className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
                    {filtered.map((row, index) => (
                      <article
                        key={row.variant._id}
                        style={{ "--delay": `${Math.min(index, 4) * 25}ms` }}
                        className="parts-card overflow-hidden rounded-2xl border border-slate-200 bg-white"
                      >
                        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                          <h4 className="text-xl font-semibold text-[#122738]">{row.variant.watts}</h4>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[row.level].badge}`}>
                            {STATUS[row.level].label}
                          </span>
                        </header>

                        <div className="space-y-4 p-4">
                          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                            <div>
                              <dt className="text-xs text-slate-600">Buildable units</dt>
                              <dd className={`mt-1 text-2xl font-semibold tabular-nums ${STATUS[row.level].text}`}>
                                {number.format(row.capacity)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-slate-600">Potential output value</dt>
                              <dd className="mt-1 break-words text-sm font-semibold text-[#122738]">
                                {money.format(row.value)}
                              </dd>
                            </div>
                          </dl>

                          {row.parts.length > 0 ? (
                            <>
                              <p className="text-xs text-slate-600">
                                <strong className="text-slate-800">Limiting parts:</strong>{" "}
                                {row.limiting.join(", ")}
                              </p>

                              <table className="w-full text-left text-sm">
                                <caption className="sr-only">Parts for {row.variant.watts}</caption>
                                <thead className="text-xs text-slate-500">
                                  <tr>
                                    <th scope="col" className="pb-2 font-medium">Part</th>
                                    <th scope="col" className="pb-2 text-right font-medium">In stock</th>
                                    <th scope="col" className="pb-2 text-right font-medium">Per unit</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {row.parts.map((part, partIndex) => (
                                    <tr key={partIndex}>
                                      <th scope="row" className="py-2 pr-2 font-medium text-slate-700">{part.name}</th>
                                      <td className={`py-2 text-right tabular-nums ${STATUS[getLevel(part.possible)].text}`}>
                                        {number.format(part.available)}
                                      </td>
                                      <td className="py-2 text-right text-slate-600 tabular-nums">
                                        {number.format(part.required)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </>
                          ) : (
                            <p className="text-sm text-slate-600">No required parts are configured for this type.</p>
                          )}

                          {stockActions(row)}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div
                    role="region"
                    aria-label="Compare watt variants and available parts"
                    tabIndex={0}
                    className="overflow-auto rounded-2xl border border-slate-200 bg-white focus-visible:outline-blue-600"
                  >
                    <table className="w-full min-w-max border-separate border-spacing-0 text-left text-sm">
                      <caption className="sr-only">Production comparison for {typeName}</caption>
                      <thead className="bg-slate-50 text-xs text-slate-600">
                        <tr>
                          <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-4 py-3">Watts</th>
                          {(selectedType.parts ?? []).map((part, index) => (
                            <th key={index} scope="col" className="px-4 py-3 text-right">
                              {part.partsName}
                              <span className="block font-normal">Stock / per unit</span>
                            </th>
                          ))}
                          <th scope="col" className="px-4 py-3 text-right">Buildable units</th>
                          <th scope="col" className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((row) => (
                          <tr key={row.variant._id} className="parts-row group hover:bg-slate-50">
                            <th scope="row" className="sticky left-0 border-t border-slate-100 bg-white px-4 py-3 font-semibold group-hover:bg-slate-50">
                              {row.variant.watts}
                            </th>
                            {row.parts.map((part, index) => (
                              <td key={index} className="border-t border-slate-100 px-4 py-3 text-right tabular-nums">
                                {part.available} / {part.required}
                                <span className="block text-xs text-slate-500">
                                  {number.format(part.possible)} buildable
                                </span>
                              </td>
                            ))}
                            <td className="border-t border-slate-100 px-4 py-3 text-right">
                              <span className={`rounded-full px-2.5 py-1 font-semibold tabular-nums ${STATUS[row.level].badge}`}>
                                {number.format(row.capacity)}
                              </span>
                            </td>
                            <td className="border-t border-slate-100 px-3 py-2">
                              {stockActions(row, true)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {showTypeForm && (
        <Modal title="New product type" onClose={() => setTypeShowForm(false)}>
          <LightTypeForm
            setTypeShowForm={setTypeShowForm}
            fetchData={fetchData}
            lightTypes={catalog.types}
          />
        </Modal>
      )}

      {showForm && (
        <Modal title="New watts variant" onClose={() => setShowForm(false)}>
          <LightWatts
            setShowForm={setShowForm}
            showForm={showForm}
            fetchData={fetchData}
            lightWatts={catalog.variants}
            lightTypes={catalog.types}
            handleTypeSelect={handleTypeSelect}
          />
        </Modal>
      )}

      {showUpdateForm && selectedType && movement && movementIndex >= 0 && (
        <Modal
          title={`${movement.operation === "add" ? "Add" : "Remove"} stock · ${movement.watts}`}
          onClose={() => setShowUpdateForm(false)}
        >
          <UpdateForm
            getWatt={movement.watts}
            setShowUpdateForm={setShowUpdateForm}
            fetchData={fetchData}
            selectedWattsId={movement.id}
            arithType={movement.operation}
            getIndex={movementIndex}
            selectedWatts={selectedWatts}
            selectedType={selectedType}
          />
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title="Delete watts variant?"
          busy={deleting}
          onClose={() => setDeleteTarget(null)}
        >
          <div className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle size={20} className="mt-0.5 shrink-0 text-rose-700" aria-hidden="true" />
              <p className="text-sm leading-6 text-slate-700">
                Permanently delete <strong>{deleteTarget.watts}</strong> from{" "}
                <strong>{deleteTarget.typeName}</strong>? This action cannot be undone.
              </p>
            </div>

            {deleteError && (
              <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
                {deleteError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={secondary}
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`${button} bg-rose-700 text-white hover:bg-rose-800`}
                disabled={deleting}
                onClick={confirmDelete}
              >
                {deleting && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
                {deleting ? "Deleting…" : "Delete variant"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  );
}
