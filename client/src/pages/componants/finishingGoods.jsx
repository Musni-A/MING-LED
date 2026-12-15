import { useEffect, useMemo, useRef, useState } from "react";
import { useLoaderData } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  History,
  LoaderCircle,
  Minus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";

import {
  getLightWatts,
  updateProductStock,
  bulkUpdateProducts,
  productPriceUpdate,
} from "../../api/lightAPI";
import { getLightType } from "../../api/lightTypeAPI";

const PAGE_SIZE = 12;
const DEFAULT_MIN_STOCK = 10;
const DISTRIBUTORS = ["Trincomale", "Ampara", "Badulla", "Colombo"];

const currency = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  maximumFractionDigits: 2,
});

const fieldClass =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100";

const buttonClass =
  "ming-button inline-flex min-h-11 items-center justify-center gap-2 rounded-xl " +
  "px-4 text-sm font-semibold focus-visible:outline-blue-600 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const primaryButton = `${buttonClass} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white hover:from-[#183a4d] hover:to-[#1d4ed8]`;
const secondaryButton = `${buttonClass} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

const iconButton =
  "ming-button inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl " +
  "text-slate-600 hover:bg-blue-50 hover:text-blue-800 " +
  "focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-40";

// All animations are scoped to this inventory component.
const inventoryStyles = `
  @keyframes ming-inventory-rise {
    from { opacity: 0; transform: translateY(8px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @keyframes ming-inventory-fade {
    from { opacity: 0; }
    to   { opacity: 1; }
  }

  @keyframes ming-inventory-dialog {
    from { opacity: 0; transform: translateY(12px) scale(.99); }
    to   { opacity: 1; transform: translateY(0) scale(1); }
  }

  @keyframes ming-inventory-backdrop {
    from { background-color: rgb(2 6 23 / 0%); }
    to   { background-color: rgb(2 6 23 / 60%); }
  }

  .ming-inventory dialog::backdrop {
    background-color: rgb(2 6 23 / 60%);
  }

  @media (prefers-reduced-motion: no-preference) {
    .ming-inventory .ming-stat {
      animation: ming-inventory-rise 320ms cubic-bezier(.2,.75,.25,1) backwards;
      animation-delay: var(--enter-delay, 0ms);
    }

    .ming-inventory .ming-product-row {
      animation: ming-inventory-fade 200ms ease-out backwards;
      animation-delay: var(--enter-delay, 0ms);
    }

    .ming-inventory dialog[open] {
      animation: ming-inventory-dialog 220ms cubic-bezier(.2,.8,.25,1);
    }

    .ming-inventory dialog[open]::backdrop {
      animation: ming-inventory-backdrop 180ms ease-out;
    }

    .ming-inventory .ming-bulk-row {
      animation: ming-inventory-rise 160ms ease-out;
    }

    .ming-inventory .ming-button {
      transition: transform 130ms ease-out, background-color 150ms ease-out,
                  color 150ms ease-out, border-color 150ms ease-out;
    }

    .ming-inventory .ming-button:enabled:active {
      transform: scale(.97);
    }
  }

  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .ming-inventory .ming-header-action:enabled:hover:not(:active) {
      transform: translateY(-2px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ming-inventory .animate-spin { animation: none; }
  }
`;

function productLabel(product) {
  return product.watts || product.name || product.sku || "Product";
}

function stockStatus(product) {
  const quantity = Number(product.quantity ?? 0);
  const minimum = Number(product.minStock ?? DEFAULT_MIN_STOCK);

  if (quantity === 0) {
    return { label: "Out of stock", color: "bg-rose-50 text-rose-800" };
  }

  if (quantity <= minimum) {
    return { label: "Low stock", color: "bg-amber-50 text-amber-800" };
  }

  return { label: "In stock", color: "bg-emerald-50 text-emerald-800" };
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-GB");
}

function getErrorMessage(error, fallback) {
  return error?.response?.data?.message || error?.message || fallback;
}

function Field({ label, children }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </span>
      {children}
    </label>
  );
}

function DeliveryFields() {
  return (
    <>
      <Field label="Invoice number">
        <input
          name="invoiceNumber"
          className={fieldClass}
          required
          maxLength={100}
          pattern=".*\S.*"
          title="Enter an invoice number."
          placeholder="Invoice number"
        />
      </Field>
      <Field label="Distributor">
        <select name="distributor" required defaultValue="" className={fieldClass}>
          <option value="">Select distributor</option>
          {DISTRIBUTORS.map((name) => <option key={name}>{name}</option>)}
        </select>
      </Field>
    </>
  );
}

function deliveryDetails(form, operation) {
  if (operation !== "sale") return {};
  const data = new FormData(form);
  return { invoiceNumber: data.get("invoiceNumber").trim(), distributor: data.get("distributor") };
}

function Modal({ title, wide = false, busy = false, onClose, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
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
      ref={dialogRef}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
      className={`fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_1.5rem)]
        overflow-y-auto overscroll-contain rounded-2xl border-0 bg-white p-0
        text-slate-900 shadow-2xl ${wide ? "max-w-4xl" : "max-w-lg"}`}
    >
      <div>
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
          <h2 className="text-lg font-semibold text-[#122738]">{title}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            className={iconButton}
            disabled={busy}
            onClick={onClose}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export default function ProductInventory({
  setShowDeliveryHistory,
  showDeliveryHistory = "hidden",
}) {
  const canEditPrice = useLoaderData().jobRole === "Admin";
  const [products, setProducts] = useState([]);
  const [lightTypes, setLightTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [page, setPage] = useState(1);

  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const savingRef = useRef(false);

  const [price, setPrice] = useState("");
  const [operation, setOperation] = useState("restock");
  const [quantity, setQuantity] = useState("");

  const [bulkQuantities, setBulkQuantities] = useState({});

  // Load products on entry and refresh after a successful update.
  useEffect(() => {
    let active = true;

    async function loadProducts() {
      setLoading(true);
      setLoadError("");

      try {
        const response = await getLightWatts();
        if (active) setProducts(response.data);
      } catch (error) {
        if (active) {
          setLoadError(getErrorMessage(error, "Could not load inventory."));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProducts();

    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;

    async function loadTypes() {
      try {
        const response = await getLightType();
        if (active) setLightTypes(response.data);
      } catch {
        if (active) toast.error("Could not load the product type list.");
      }
    }

    loadTypes();

    return () => {
      active = false;
    };
  }, []);

  const inventory = useMemo(
    () => products.filter((product) => product.watts !== "All watts"),
    [products]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return inventory.filter((product) => {
      if (typeFilter && product.typeName !== typeFilter) return false;
      if (!query) return true;

      return [product.watts, product.name, product.sku, product.typeName].some(
        (value) => String(value ?? "").toLowerCase().includes(query)
      );
    });
  }, [inventory, search, typeFilter]);

  const stats = useMemo(() => {
    let low = 0;
    let empty = 0;
    let value = 0;

    for (const product of filtered) {
      const stock = Number(product.quantity ?? 0);
      const minimum = Number(product.minStock ?? DEFAULT_MIN_STOCK);

      if (stock === 0) empty += 1;
      else if (stock > 0 && stock <= minimum) low += 1;

      value += stock * Number(product.price ?? 0);
    }

    return { low, empty, value };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageProducts = filtered.slice(start, start + PAGE_SIZE);

  const bulkProducts = useMemo(
    () =>
      modal === "bulk"
        ? filtered.filter((product) => product._id in bulkQuantities)
        : [],
    [filtered, bulkQuantities, modal]
  );

  function invalidQuantity(product) {
    const units = Number(bulkQuantities[product._id]);

    return (
      !Number.isSafeInteger(units) ||
      units < 0 ||
      (operation === "sale" && units > Number(product.quantity))
    );
  }

  const changedProducts = bulkProducts.filter(
    (product) => Number(bulkQuantities[product._id]) > 0
  );

  const totalUnits = changedProducts.reduce(
    (sum, product) => sum + Number(bulkQuantities[product._id]),
    0
  );

  const invalidBulk = bulkProducts.some(invalidQuantity);

  function openProduct(product, view) {
    setSelected(product);
    setPrice(String(product.price ?? 0));
    setOperation("restock");
    setQuantity("");
    setFormError("");
    setModal(view);
  }

  function openBulk() {
    setOperation("restock");
    setBulkQuantities({});
    setFormError("");
    setModal("bulk");
  }

  function closeModal() {
    if (!savingRef.current) setModal(null);
  }

  function removeBulkProduct(id) {
    setBulkQuantities((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }

  async function runSave(action, successMessage) {
    if (savingRef.current) return;

    savingRef.current = true;
    setBusy(true);
    setFormError("");

    try {
      const response = await action();
      if (response?.data?.updated) {
        // Keep scroll position, search and pagination when updating one row after another.
        const changed = new Map(response.data.updated.map((product) => [product._id, product]));
        setProducts((previous) => previous.map((product) =>
          changed.has(product._id) ? { ...product, ...changed.get(product._id) } : product
        ));
      } else {
        setReloadKey((key) => key + 1);
      }
      setModal(null);
      toast.success(successMessage);
    } catch (error) {
      if (error.response?.status === 409) {
        setReloadKey((key) => key + 1);
        setModal(null);
        toast.error(getErrorMessage(error, "Stock changed. Review the inventory and try again."));
        return;
      }
      setFormError(getErrorMessage(error, "Could not save changes."));
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }

  function savePrice(event) {
    event.preventDefault();
    const amount = Number(price);

    if (price.trim() === "" || !Number.isFinite(amount) || amount < 0) {
      setFormError("Enter a valid price.");
      return;
    }

    runSave(async () => {
      const response = await productPriceUpdate({
        productId: selected._id,
        price: amount,
      });

      if (response?.data?.success === false) {
        throw new Error(response.data.message || "Price update failed.");
      }
    }, "Product price updated.");
  }

  const isSale = operation === "sale";
  const current = Number(selected?.quantity ?? 0);
  const units = Number(quantity);
  const after = current + (isSale ? -units : units);
  const validUnits = Number.isSafeInteger(units) && units > 0 && Number.isSafeInteger(after) && after >= 0;
  const validPrice = price !== "" && Number.isFinite(Number(price)) && Number(price) >= 0;
  const priceChanged = canEditPrice && Number(price) !== Number(selected?.price ?? 0);
  const quantityError = isSale && current === 0
    ? "This product is out of stock. Restock it before recording a sale."
    : isSale && units > current
      ? `Only ${current} units are available.`
      : quantity && !validUnits ? "Enter a positive whole number of units." : "";

  function saveSingleStock(event) {
    event.preventDefault();
    if (!validUnits || !validPrice) return;
    const form = event.currentTarget;
    const data = {
      type: operation,
      quantity: units,
      expectedQuantity: current,
      expectedPrice: selected.price,
      reason: form.elements.reason.value.trim(),
      ...(priceChanged ? { price: Number(price) } : {}),
      ...deliveryDetails(form, operation),
    };
    runSave(
      () => updateProductStock(selected._id, data),
      `${productLabel(selected)} · ${selected.typeName} — ${units} ${units === 1 ? "unit" : "units"} ${isSale ? "sold" : "added"}.`
    );
  }

  function saveBulk(event) {
    event.preventDefault();
    if (!changedProducts.length || invalidBulk) {
      setFormError("Check the quantities before applying the movement.");
      return;
    }
    const delivery = deliveryDetails(event.currentTarget, operation);
    const updates = changedProducts.map((product) => ({
      productId: product._id,
      type: operation,
      quantity: Number(bulkQuantities[product._id]),
      expectedQuantity: product.quantity,
      expectedPrice: product.price,
      ...delivery,
    }));
    runSave(
      () => bulkUpdateProducts(updates),
      `${isSale ? "Sale" : "Restock"} recorded for ${totalUnits} units.`
    );
  }

  if (showDeliveryHistory !== "hidden") return null;

  return (
    <main className="ming-inventory min-h-full min-w-0 bg-[#f4f8fc] p-3 text-slate-900 sm:p-5 lg:p-8">
      <style>{inventoryStyles}</style>
      <Toaster position="top-right" />

      <div className="mx-auto max-w-7xl space-y-5">
        {/* Header */}
        <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
              Product inventory
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Track finished goods, receive stock, and record deliveries.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${secondaryButton} ming-header-action`}
              onClick={() => setShowDeliveryHistory("block")}
            >
              <History size={17} aria-hidden="true" />
              Movement history
            </button>

            <button
              type="button"
              className={`${primaryButton} ming-header-action`}
              disabled={loading || Boolean(loadError) || filtered.length === 0}
              onClick={openBulk}
            >
              <RefreshCw size={17} aria-hidden="true" />
              Stock movement
            </button>
          </div>
        </header>

        {/* Animated summary cards */}
        <dl
          aria-label="Summary for matching products"
          className="grid grid-cols-2 gap-3 xl:grid-cols-4"
        >
          {[
            ["Products", filtered.length, "text-[#122738]"],
            ["Low stock", stats.low, "text-amber-700"],
            ["Out of stock", stats.empty, "text-rose-700"],
            ["Stock value", currency.format(stats.value), "text-emerald-800"],
          ].map(([label, value, color], index) => (
            <div
              key={label}
              style={{ "--enter-delay": `${index * 40}ms` }}
              className="ming-stat min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
            >
              <dt className="text-xs font-semibold text-slate-600">{label}</dt>
              <dd className={`mt-2 break-words text-xl font-semibold tracking-tight tabular-nums sm:text-2xl ${color}`}>
                {loading || loadError ? "—" : value}
              </dd>
            </div>
          ))}
        </dl>

        {/* Search, filters, and product table */}
        <section
          aria-label="Inventory products"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
        >
          <div className="grid gap-3 border-b border-slate-200 p-4 md:grid-cols-[1fr_15rem]">
            <Field label="Search inventory">
              <span className="relative block">
                <Search
                  size={17}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={search}
                  placeholder="Search watts, name, type, or SKU"
                  className={`${fieldClass} pl-10`}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </span>
            </Field>

            <Field label="Product type">
              <select
                className={fieldClass}
                value={typeFilter}
                onChange={(event) => {
                  setTypeFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All product types</option>
                {lightTypes.map((type) => (
                  <option key={type._id} value={type.typeName}>
                    {type.typeName}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {loading ? (
            <p role="status" className="flex items-center justify-center gap-2 py-14 text-sm text-slate-600">
              <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
              Loading inventory…
            </p>
          ) : loadError ? (
            <div role="alert" className="space-y-3 p-8 text-center">
              <p className="text-sm text-rose-700">{loadError}</p>
              <button className={secondaryButton} onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <Package className="mx-auto mb-3 text-slate-400" size={28} aria-hidden="true" />
              <p className="font-semibold">No matching products</p>
              {(search || typeFilter) && (
                <button
                  className="mt-2 text-sm font-semibold text-blue-700 underline"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("");
                    setPage(1);
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="block w-full text-left text-sm md:table">
                  <caption className="sr-only">Finished goods inventory</caption>
                  <thead className="hidden bg-slate-50 text-xs text-slate-600 md:table-header-group">
                    <tr>
                      {["Product", "Stock", "Status", "Unit price", "Actions"].map((heading) => (
                        <th key={heading} scope="col" className="px-4 py-3 font-semibold">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="block divide-y divide-slate-100 md:table-row-group">
                    {pageProducts.map((product, index) => {
                      const status = stockStatus(product);
                      const label = productLabel(product);

                      return (
                        <tr
                          key={product._id}
                          style={{ "--enter-delay": `${index * 20}ms` }}
                          className="ming-product-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 hover:bg-slate-50 md:table-row md:p-0"
                        >
                          <td className="min-w-0 break-words md:px-4 md:py-3">
                            <div className="font-semibold text-[#122738]">{label}</div>
                            <div className="mt-0.5 text-xs text-slate-500">{product.typeName}</div>
                          </td>
                          <td className="col-start-1 row-start-2 font-semibold tabular-nums md:px-4 md:py-3">
                            <span className="mr-2 text-xs font-normal text-slate-500 md:hidden">Stock</span>
                            {product.quantity}
                          </td>
                          <td className="col-start-2 row-start-1 text-right md:px-4 md:py-3 md:text-left">
                            <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${status.color}`}>
                              {status.label}
                            </span>
                          </td>
                          <td className="text-right tabular-nums md:whitespace-nowrap md:px-4 md:py-3 md:text-left">
                            {currency.format(product.price ?? 0)}
                            <span className="text-xs text-slate-500 md:hidden"> / unit</span>
                          </td>
                          <td className="col-span-2 md:px-4 md:py-2">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                className={`${buttonClass} flex-1 whitespace-nowrap bg-blue-50 text-blue-800 hover:bg-blue-100 md:flex-none`}
                                aria-label={`Update stock for ${label} ${product.typeName}`}
                                onClick={() => openProduct(product, "stock")}
                              >
                                <RefreshCw size={15} aria-hidden="true" />
                                Update stock
                              </button>
                              {canEditPrice && (
                                <button
                                  className={iconButton}
                                  aria-label={`Edit price for ${label} ${product.typeName}`}
                                  title="Edit price"
                                  onClick={() => openProduct(product, "price")}
                                >
                                  <Pencil size={16} aria-hidden="true" />
                                </button>
                              )}
                              <button
                                className={iconButton}
                                aria-label={`View details for ${label} ${product.typeName}`}
                                title="View product details"
                                onClick={() => openProduct(product, "details")}
                              >
                                <Eye size={17} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2">
                <p className="text-xs text-slate-600">
                  {start + 1}–{start + pageProducts.length} of {filtered.length} products
                </p>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <button
                    className={iconButton}
                    aria-label="Previous page"
                    disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <span>Page {currentPage} of {totalPages}</span>
                  <button
                    className={iconButton}
                    aria-label="Next page"
                    disabled={currentPage === totalPages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      </div>

      {/* Product details */}
      {modal === "details" && selected && (
        <Modal title="Product details" onClose={closeModal}>
          <div className="space-y-5 p-5">
            <div className="flex items-center gap-3">
              {selected.image ? (
                <img
                  src={selected.image}
                  alt={selected.name || productLabel(selected)}
                  className="h-16 w-16 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <span className="grid h-16 w-16 place-items-center rounded-xl bg-blue-50 text-blue-800">
                  <Package size={26} aria-hidden="true" />
                </span>
              )}
              <div>
                <h3 className="text-lg font-semibold">{productLabel(selected)}</h3>
                <p className="text-sm text-slate-600">{selected.typeName}</p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              {[
                ["Product name", selected.name],
                ["SKU", selected.sku],
                ["Type", selected.type || selected.typeName],
                ["Category", selected.category],
                ["Price", currency.format(selected.price ?? 0)],
                ["Cost", selected.cost != null ? currency.format(selected.cost) : "—"],
                ["Current stock", selected.quantity],
                ["Minimum stock", selected.minStock ?? DEFAULT_MIN_STOCK],
                ["Maximum stock", selected.maxStock ?? "Unlimited"],
                ["Unit", selected.unit || "pcs"],
                ["Warehouse", selected.location?.warehouse],
                ["Shelf", selected.location?.shelf],
                ["Bin", selected.location?.bin],
                ["Supplier", selected.supplier?.name],
                ["Supplier contact", selected.supplier?.contact],
                ["Supplier email", selected.supplier?.email],
                ["Created", formatDate(selected.createdAt)],
                ["Last updated", formatDate(selected.updatedAt)],
              ]
                .filter(([, value]) => value != null && value !== "")
                .map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="mt-1 break-words text-sm font-medium">{String(value)}</dd>
                  </div>
                ))}
            </dl>

            {selected.description && (
              <p className="border-t border-slate-200 pt-3 text-sm text-slate-600">
                {selected.description}
              </p>
            )}

            <button className={primaryButton} onClick={() => openProduct(selected, "stock")}>
              <Plus size={16} aria-hidden="true" /> Update stock
            </button>
          </div>
        </Modal>
      )}

      {/* Price editing and single-product stock updates */}
      {(modal === "price" || modal === "stock") && selected && (
        <Modal
          title={modal === "price" ? "Edit unit price" : "Update stock"}
          busy={busy}
          onClose={closeModal}
        >
          <form onSubmit={modal === "price" ? savePrice : saveSingleStock}>
            <fieldset disabled={busy} className="min-w-0 space-y-4 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800">
                  <Package size={22} aria-hidden="true" />
                </span>
                <div className="min-w-0 break-words">
                  <h3 className="font-semibold text-[#122738]">{productLabel(selected)} · {selected.typeName}</h3>
                  <p className="text-sm text-slate-600">
                    {modal === "price" ? `${current} units in stock` : `${currency.format(selected.price ?? 0)} per unit`}
                  </p>
                </div>
              </div>

              {modal === "stock" && (
                <>
                  <div role="group" aria-label="Movement type" className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                    {["restock", "sale"].map((type) => (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={operation === type}
                        onClick={() => setOperation(type)}
                        className={`ming-button flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold
                          ${operation === type ? "bg-white text-blue-800 shadow-sm" : "text-slate-600 hover:text-blue-800"}`}
                      >
                        {type === "sale" ? <Minus size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                        {type === "sale" ? "Sale" : "Restock"}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label htmlFor="stock-quantity" className="mb-1.5 block text-sm font-medium text-slate-700">
                      {isSale ? "Units to sell" : "Units to add"}
                    </label>
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label="Decrease quantity" className={`${iconButton} border border-slate-300`}
                        disabled={units <= 1} onClick={() => setQuantity(String(units - 1))}>
                        <Minus size={18} aria-hidden="true" />
                      </button>
                      <input
                        id="stock-quantity"
                        required
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        max={isSale ? current : undefined}
                        placeholder="0"
                        value={quantity}
                        aria-invalid={Boolean(quantityError)}
                        aria-describedby={quantityError ? "stock-error" : undefined}
                        onChange={(event) => setQuantity(event.target.value)}
                        className={`${fieldClass} min-w-0 text-center font-semibold tabular-nums`}
                      />
                      <button type="button" aria-label="Increase quantity" className={`${iconButton} border border-slate-300`}
                        disabled={isSale && units >= current} onClick={() => setQuantity(String(units + 1))}>
                        <Plus size={18} aria-hidden="true" />
                      </button>
                    </div>
                    {quantityError && <p id="stock-error" role="alert" className="mt-2 text-sm text-rose-700">{quantityError}</p>}
                  </div>

                  {isSale && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <DeliveryFields />
                    </div>
                  )}
                </>
              )}

              <div className={modal === "stock" && canEditPrice ? "grid gap-3 sm:grid-cols-2" : ""}>
                {canEditPrice && (
                  <Field label="Unit price (LKR)">
                    <input required type="number" min="0" step="0.01" className={fieldClass}
                      value={price} onChange={(event) => setPrice(event.target.value)} />
                  </Field>
                )}
                {modal === "stock" && (
                  <Field label="Reason (optional)">
                    <input name="reason" maxLength={250} className={fieldClass}
                      placeholder={isSale ? "e.g. Customer order" : "e.g. Production batch"} />
                  </Field>
                )}
              </div>

              {modal === "stock" && (
                <div aria-live="polite" className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-sm">
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 tabular-nums">
                    <div className="min-w-0">
                      <p className="text-slate-600">Current stock</p>
                      <p className="break-words text-xl font-semibold text-[#122738]">{current}</p>
                    </div>
                    <ArrowRight size={18} className="text-slate-400" aria-hidden="true" />
                    <div className="min-w-0 text-right">
                      <p className="text-slate-600">{isSale ? "After sale" : "After restock"}</p>
                      <p className="break-words text-xl font-semibold text-blue-800">{validUnits ? after : "—"}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-between gap-1 border-t border-blue-100 pt-3">
                    <span className="text-slate-600">{isSale ? "Sale total" : "Value added"}</span>
                    <strong className="break-words tabular-nums">{validUnits && validPrice ? currency.format(units * Number(price)) : "—"}</strong>
                  </div>
                  {priceChanged && validPrice && <p className="mt-2 text-blue-800">This will also update the unit price to {currency.format(Number(price))}.</p>}
                </div>
              )}

              {formError && (
                <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button type="button" className={secondaryButton} onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className={primaryButton} disabled={busy || !validPrice || (modal === "stock" && !validUnits)}>
                  {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
                  {busy ? "Saving…" : modal === "price" ? "Save price" : isSale ? "Record sale" : "Apply restock"}
                </button>
              </div>
            </fieldset>
          </form>
        </Modal>
      )}

      {/* Bulk sale and restock */}
      {modal === "bulk" && (
        <Modal title="Stock movement" wide busy={busy} onClose={closeModal}>
          <form onSubmit={saveBulk}>
            <fieldset disabled={busy} className="min-w-0 space-y-5 p-4 sm:p-6">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Movement type">
                  <select
                    className={fieldClass}
                    value={operation}
                    onChange={(event) => setOperation(event.target.value)}
                  >
                    <option value="restock">Restock</option>
                    <option value="sale">Sale / delivery</option>
                  </select>
                </Field>

                {isSale && <DeliveryFields />}
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 basis-full sm:flex-1">
                  <Field label="Add a product">
                    <select
                      className={fieldClass}
                      value=""
                      onChange={(event) => {
                        const id = event.target.value;
                        if (id) {
                          setBulkQuantities((previous) => ({ ...previous, [id]: "" }));
                        }
                      }}
                    >
                      <option value="">Choose a product</option>
                      {filtered
                        .filter((product) => !(product._id in bulkQuantities))
                        .map((product) => (
                          <option key={product._id} value={product._id}>
                            {productLabel(product)} · {product.typeName} · {product.quantity} available
                          </option>
                        ))}
                    </select>
                  </Field>
                </div>

                <button
                  type="button"
                  className={secondaryButton}
                  disabled={bulkProducts.length === filtered.length}
                  onClick={() => {
                    setBulkQuantities((previous) =>
                      Object.fromEntries(
                        filtered.map((product) => [
                          product._id,
                          previous[product._id] ?? "",
                        ])
                      )
                    );
                  }}
                >
                  Select all ({filtered.length})
                </button>

                <button
                  type="button"
                  className={secondaryButton}
                  disabled={bulkProducts.length === 0}
                  onClick={() => setBulkQuantities({})}
                >
                  Clear
                </button>
              </div>

              {bulkProducts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 p-7 text-center text-sm text-slate-600">
                  Choose a product to enter a quantity and preview its new stock.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                  {bulkProducts.map((product) => {
                    const id = product._id;
                    const units = Number(bulkQuantities[id]);
                    const current = Number(product.quantity ?? 0);
                    const after = operation === "restock" ? current + units : current - units;
                    const invalid = invalidQuantity(product);

                    return (
                      <li
                        key={id}
                        className="ming-bulk-row grid grid-cols-[1fr_auto] items-center gap-3 p-3
                          sm:grid-cols-[1fr_7rem_8rem_auto]"
                      >
                        <div className="col-span-2 min-w-0 sm:col-span-1">
                          <p className="font-semibold">
                            {productLabel(product)} · {product.typeName}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">
                            In stock: {current}
                          </p>
                        </div>

                        <Field label={operation === "restock" ? "Units to add" : "Units to sell"}>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            max={operation === "sale" ? current : undefined}
                            aria-label={`Quantity for ${productLabel(product)} ${product.typeName}`}
                            aria-invalid={invalid}
                            placeholder="0"
                            value={bulkQuantities[id]}
                            className={fieldClass}
                            onChange={(event) => {
                              const value = event.target.value;
                              setBulkQuantities((previous) => ({
                                ...previous,
                                [id]: value,
                              }));
                            }}
                          />
                        </Field>

                        <div>
                          <p className="text-xs text-slate-500">After movement</p>
                          <p className={`text-sm font-semibold tabular-nums ${invalid ? "text-rose-700" : "text-slate-900"}`}>
                            {invalid ? "Check quantity" : `${after} units`}
                          </p>
                        </div>

                        <button
                          type="button"
                          className={iconButton}
                          aria-label={`Remove ${productLabel(product)} ${product.typeName}`}
                          title="Remove product"
                          onClick={() => removeBulkProduct(id)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {invalidBulk && (
                <p role="alert" className="flex items-center gap-2 text-sm text-rose-700">
                  <AlertTriangle size={16} aria-hidden="true" />
                  Enter whole units. A sale cannot exceed the available stock.
                </p>
              )}

              {formError && (
                <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
                  {formError}
                </p>
              )}

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <p className="text-sm text-slate-600" aria-live="polite">
                  <strong className="text-slate-900">{totalUnits}</strong> units
                  {" · "}
                  {changedProducts.length} products with changes
                </p>

                <div className="flex gap-2">
                  <button type="button" className={secondaryButton} onClick={closeModal}>
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className={primaryButton}
                    disabled={busy || invalidBulk || changedProducts.length === 0}
                  >
                    {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
                    {busy ? "Saving…" : operation === "sale" ? "Record sale" : "Apply restock"}
                  </button>
                </div>
              </footer>
            </fieldset>
          </form>
        </Modal>
      )}
    </main>
  );
}
