import { createElement, useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  AlertTriangle,
  Boxes,
  CalendarCheck,
  Cog,
  PackageCheck,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";

import { getLightWatts } from "../api/lightAPI";
import { getLightType } from "../api/lightTypeAPI";
import { getAllUsers, getAttendance } from "../api/userAPI";
import NavBar from "./navBar";
import TopBar from "./topBar";

const DEFAULT_MIN_STOCK = 10;

const currency = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  currencyDisplay: "code",
  maximumFractionDigits: 0,
});

const number = new Intl.NumberFormat("en-LK");

function getToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function getErrorMessage(error) {
  return (
    error?.response?.data?.message ||
    error?.message ||
    "Could not load this summary."
  );
}

async function fetchSummaryData() {
  const [productResult, typeResult, userResult, attendanceResult] = await Promise.allSettled([
    getLightWatts(),
    getLightType(),
    getAllUsers(),
    getAttendance(getToday()),
  ]);
  const errors = {};

  if (productResult.status === "rejected") {
    errors.products = getErrorMessage(productResult.reason);
  }
  if (typeResult.status === "rejected") {
    errors.parts = getErrorMessage(typeResult.reason);
  }
  if (userResult.status === "rejected") {
    errors.users = getErrorMessage(userResult.reason);
  }
  if (attendanceResult.status === "rejected") {
    errors.attendance = getErrorMessage(attendanceResult.reason);
  }

  return {
    products: productResult.status === "fulfilled" ? productResult.value.data : null,
    types: typeResult.status === "fulfilled" ? typeResult.value.data : null,
    users: userResult.status === "fulfilled" ? userResult.value.data : null,
    attendance:
      attendanceResult.status === "fulfilled" ? attendanceResult.value.data : null,
    errors,
  };
}

function SummaryCard({ label, value, detail, icon: Icon, tone }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-600">{label}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-[#122738]">
            {value}
          </p>
        </div>
        <span className={`grid h-11 w-11 place-items-center rounded-xl ${tone}`}>
          {createElement(Icon, { size: 20, "aria-hidden": true })}
        </span>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">{detail}</p>
    </article>
  );
}

function DataMessage({ error, loading, empty, children }) {
  if (loading) {
    return <p className="py-8 text-center text-sm text-slate-500">Loading…</p>;
  }
  if (error) {
    return (
      <p role="alert" className="py-5 text-sm leading-6 text-rose-700">
        {error}
      </p>
    );
  }
  if (empty) {
    return <p className="py-8 text-center text-sm text-slate-500">{empty}</p>;
  }
  return children;
}

export default function Dashboard() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [partsSearch, setPartsSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState(null);
  const [types, setTypes] = useState(null);
  const [users, setUsers] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [errors, setErrors] = useState({});

  const jobRole = localStorage.getItem("jobRole");

  useEffect(() => {
    let active = true;

    fetchSummaryData().then((summary) => {
      if (!active) return;
      setProducts(summary.products);
      setTypes(summary.types);
      setUsers(summary.users);
      setAttendance(summary.attendance);
      setErrors(summary.errors);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  function refreshSummary() {
    setLoading(true);
    setErrors({});
    setRefreshKey((key) => key + 1);
  }

  const stockSummary = useMemo(() => {
    if (!Array.isArray(products)) return null;

    const lowStock = products
      .filter((product) => {
        const quantity = Number(product.quantity ?? 0);
        const minimum = Number(product.minStock ?? DEFAULT_MIN_STOCK);
        return quantity <= minimum;
      })
      .sort((left, right) => Number(left.quantity ?? 0) - Number(right.quantity ?? 0));

    const byType = products.reduce((summary, product) => {
      const type = product.typeName || "Other";
      summary[type] = (summary[type] || 0) + Math.max(0, Number(product.quantity) || 0);
      return summary;
    }, {});

    return {
      lowStock,
      byType: Object.entries(byType).sort((left, right) => right[1] - left[1]),
      totalUnits: products.reduce(
        (total, product) => total + Math.max(0, Number(product.quantity) || 0),
        0,
      ),
      totalValue: products.reduce(
        (total, product) =>
          total +
          Math.max(0, Number(product.quantity) || 0) *
            Math.max(0, Number(product.price) || 0),
        0,
      ),
    };
  }, [products]);

  const partsSummary = useMemo(() => {
    if (!Array.isArray(products) || !Array.isArray(types)) return null;

    const recipes = new Map(
      types.map((type) => [type.typeName, Array.isArray(type.parts) ? type.parts : []]),
    );
    const rows = products.flatMap((variant) => {
      const recipe = recipes.get(variant.typeName) || [];
      return recipe.map((part, index) => {
        const available = Math.max(
          0,
          Number(variant.parts?.[index]?.quantity) || 0,
        );
        const required = Math.max(0, Number(part.quantity) || 0) || 1;
        return {
          key: `${variant._id || `${variant.typeName}-${variant.watts}`}-${index}`,
          typeName: variant.typeName || "Other",
          watts: variant.watts || "—",
          name: part.partsName || `Part ${index + 1}`,
          available,
          required,
          buildable: Math.floor(available / required),
        };
      });
    });

    return {
      rows: rows.sort((left, right) => left.buildable - right.buildable),
      trackedParts: new Set(rows.map((row) => row.name)).size,
      lowStockCount: rows.filter((row) => row.buildable < 10).length,
    };
  }, [products, types]);

  const filteredPartsRows = useMemo(() => {
    const query = partsSearch.trim().toLowerCase();
    if (!partsSummary || !query) return partsSummary?.rows || [];

    return partsSummary.rows.filter((row) =>
      `${row.name} ${row.typeName} ${row.watts}`.toLowerCase().includes(query),
    );
  }, [partsSearch, partsSummary]);

  if (jobRole !== "Admin") {
    const roleRoute = {
      "Component-parts-SK": "/inventory",
      "Finishing-goods-SK": "/finishedGoods",
      "Factory-Staff": "/reports",
    }[jobRole];
    return <Navigate to={roleRoute || "/"} replace />;
  }

  const maxTypeStock = Math.max(1, ...(stockSummary?.byType.map(([, total]) => total) || []));
  return (
    <div className="relative flex h-dvh min-h-0 overflow-hidden bg-[#f4f8fc] font-sans">
      <NavBar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar setSidebarOpen={setSidebarOpen} />
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl space-y-6">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">
                  Operations overview
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#122738] sm:text-3xl">
                  Good day, {localStorage.getItem("name")?.trim() || "Admin"}
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  A live summary of your people, production stock, and today’s attendance.
                </p>
              </div>
              <button
                type="button"
                onClick={refreshSummary}
                disabled={loading}
                className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
              >
                <RefreshCw
                  size={16}
                  aria-hidden="true"
                  className={loading ? "animate-spin" : ""}
                />
                Refresh summary
              </button>
            </header>

            {Object.keys(errors).length > 0 && (
              <div
                role="status"
                className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              >
                Some summary data could not be loaded. Check the affected section below.
              </div>
            )}

            <section
              aria-label="Business summary"
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"
            >
              <SummaryCard
                label="Product models"
                value={loading ? "…" : products ? products.length : "—"}
                detail="Finished LED models in the catalogue"
                icon={PackageCheck}
                tone="bg-blue-50 text-blue-700"
              />
              <SummaryCard
                label="Units in stock"
                value={loading ? "…" : stockSummary ? number.format(stockSummary.totalUnits) : "—"}
                detail={
                  stockSummary
                    ? `${currency.format(stockSummary.totalValue)} stock value`
                    : "Finished goods inventory"
                }
                icon={Boxes}
                tone="bg-violet-50 text-violet-700"
              />
              <SummaryCard
                label="Employees"
                value={loading ? "…" : users ? number.format(users.length) : "—"}
                detail={
                  errors.users
                    ? `Could not load employees: ${errors.users}`
                    : "Registered employee accounts"
                }
                icon={Users}
                tone="bg-cyan-50 text-cyan-700"
              />
              <SummaryCard
                label="Present today"
                value={loading ? "…" : attendance?.totals?.present ?? "—"}
                detail={
                  errors.attendance
                    ? `Could not load attendance: ${errors.attendance}`
                    : attendance?.totals
                    ? `${attendance.totals.onBreak} on break · ${attendance.totals.noAttendance} not checked in`
                    : "Today's attendance from the time clock"
                }
                icon={CalendarCheck}
                tone="bg-emerald-50 text-emerald-700"
              />
              <SummaryCard
                label="Tracked parts"
                value={loading ? "…" : partsSummary ? number.format(partsSummary.trackedParts) : "—"}
                detail={
                  errors.parts || errors.products
                    ? `Could not load parts inventory: ${errors.parts || errors.products}`
                    : partsSummary
                      ? `${partsSummary.lowStockCount} part/model rows support fewer than 10 buildable units`
                      : "Component inventory by product variant"
                }
                icon={Cog}
                tone="bg-amber-50 text-amber-700"
              />
            </section>

            <section className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-semibold text-[#122738]">
                      Finished goods by type
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Units available across each product category
                    </p>
                  </div>
                  <PackageCheck size={20} className="text-blue-700" aria-hidden="true" />
                </div>
                <DataMessage
                  loading={loading}
                  error={errors.products}
                  empty={products?.length === 0 ? "No finished goods have been added yet." : null}
                >
                  {stockSummary?.byType.length ? (
                    <ul className="mt-6 space-y-5">
                      {stockSummary.byType.map(([type, total]) => (
                        <li key={type}>
                          <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                            <span className="truncate font-medium text-slate-700">{type}</span>
                            <span className="shrink-0 font-semibold tabular-nums text-[#122738]">
                              {number.format(total)} units
                            </span>
                          </div>
                          <div
                            className="h-2.5 overflow-hidden rounded-full bg-slate-100"
                            role="img"
                            aria-label={`${type}: ${number.format(total)} units`}
                          >
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#122738] to-blue-500"
                              style={{ width: `${Math.max(3, (total / maxTypeStock) * 100)}%` }}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-8 text-center text-sm text-slate-500">
                      No category stock to summarize.
                    </p>
                  )}
                </DataMessage>
              </article>

              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-semibold text-[#122738]">Stock attention</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Products at or below their minimum stock level
                    </p>
                  </div>
                  <AlertTriangle size={20} className="text-amber-600" aria-hidden="true" />
                </div>
                <DataMessage
                  loading={loading}
                  error={errors.products}
                  empty={stockSummary?.lowStock.length === 0 ? "All products are above their minimum stock level." : null}
                >
                  {stockSummary?.lowStock.length > 0 && (
                    <ul className="mt-5 divide-y divide-slate-100">
                      {stockSummary.lowStock.slice(0, 5).map((product) => {
                        const quantity = Number(product.quantity ?? 0);
                        return (
                          <li
                            key={product._id || `${product.typeName}-${product.watts}`}
                            className="flex items-center justify-between gap-3 py-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#122738]">
                                {product.typeName} · {product.watts}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                {quantity === 0 ? "Out of stock" : "Low stock"}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                                quantity === 0
                                  ? "bg-rose-50 text-rose-800"
                                  : "bg-amber-50 text-amber-800"
                              }`}
                            >
                              {number.format(quantity)} left
                            </span>
                          </li>
                        );
                      })}
                      {stockSummary.lowStock.length > 5 && (
                        <li className="pt-3 text-xs text-slate-500">
                          +{stockSummary.lowStock.length - 5} more items need attention
                        </li>
                      )}
                    </ul>
                  )}
                </DataMessage>
                <Link
                  to="/finishedGoods"
                  className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:text-blue-900"
                >
                  Open finished goods
                  <span className="sr-only"> to review stock</span>
                </Link>
              </article>
            </section>

            <section aria-label="Parts inventory details">
              <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
                <header className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
                      <Cog size={19} aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-lg font-semibold text-[#122738]">
                        Parts inventory
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        Component stock and estimated buildable units by product variant
                      </p>
                    </div>
                  </div>
                  {partsSummary && (
                    <p className="text-sm text-slate-600">
                      {number.format(partsSummary.rows.length)} stock lines ·{" "}
                      <span className="font-semibold text-amber-800">
                        {number.format(partsSummary.lowStockCount)} below 10 buildable units
                      </span>
                    </p>
                  )}
                </header>

                <DataMessage
                  loading={loading}
                  error={errors.products || errors.parts}
                  empty={
                    partsSummary?.rows.length === 0
                      ? "No component inventory has been configured yet."
                      : null
                  }
                >
                  {partsSummary?.rows.length > 0 && (
                    <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                      <label className="relative block w-full sm:max-w-md">
                        <span className="sr-only">
                          Search parts by component, product type, or wattage
                        </span>
                        <Search
                          size={17}
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          type="search"
                          value={partsSearch}
                          onChange={(event) => setPartsSearch(event.target.value)}
                          placeholder="Search component, product type, or watts"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                        />
                      </label>
                      <p aria-live="polite" className="text-xs text-slate-500">
                        Showing {number.format(filteredPartsRows.length)} of{" "}
                        {number.format(partsSummary.rows.length)} stock lines
                      </p>
                    </div>
                  )}
                  {partsSummary?.rows.length > 0 && (
                    filteredPartsRows.length > 0 ? (
                      <div className="max-h-[28rem] overflow-auto">
                        <table className="w-full min-w-[720px] text-left text-sm">
                          <caption className="sr-only">
                            Parts inventory levels and estimated production capacity by product variant
                          </caption>
                          <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600">
                            <tr>
                              <th scope="col" className="px-5 py-3 font-semibold">Component</th>
                              <th scope="col" className="px-5 py-3 font-semibold">Product variant</th>
                              <th scope="col" className="px-5 py-3 text-right font-semibold">In stock</th>
                              <th scope="col" className="px-5 py-3 text-right font-semibold">Per unit</th>
                              <th scope="col" className="px-5 py-3 text-right font-semibold">Buildable units</th>
                              <th scope="col" className="px-5 py-3 text-right font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredPartsRows.map((row) => (
                              <tr key={row.key} className="hover:bg-slate-50">
                                <th scope="row" className="px-5 py-3 font-semibold text-[#122738]">
                                  {row.name}
                                </th>
                                <td className="px-5 py-3 text-slate-600">
                                  {row.typeName} · {row.watts}
                                </td>
                                <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                                  {number.format(row.available)}
                                </td>
                                <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                                  {number.format(row.required)}
                                </td>
                                <td className="px-5 py-3 text-right font-semibold tabular-nums text-[#122738]">
                                  {number.format(row.buildable)}
                                </td>
                                <td className="px-5 py-3 text-right">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                      row.buildable === 0
                                        ? "bg-rose-50 text-rose-800"
                                        : row.buildable < 10
                                          ? "bg-amber-50 text-amber-800"
                                          : "bg-emerald-50 text-emerald-800"
                                    }`}
                                  >
                                    {row.buildable === 0
                                      ? "Critical"
                                      : row.buildable < 10
                                        ? "Low"
                                        : "Ready"}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="py-8 text-center text-sm text-slate-500">
                        No parts match “{partsSearch}”.
                      </p>
                    )
                  )}
                </DataMessage>
                <footer className="border-t border-slate-100 px-5 py-3 sm:px-6">
                  <Link
                    to="/inventory"
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:text-blue-900"
                  >
                    Open parts inventory
                    <span className="sr-only"> for stock updates and history</span>
                  </Link>
                </footer>
              </article>
            </section>

            <section aria-label="Quick links" className="grid gap-3 sm:grid-cols-3">
              <Link
                to="/employee"
                className="rounded-2xl border border-slate-200 bg-white p-4 text-sm font-semibold text-[#122738] transition hover:border-blue-200 hover:bg-blue-50/50"
              >
                Manage employees
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  View employee records and access
                </span>
              </Link>
              <Link
                to="/inventory"
                className="rounded-2xl border border-slate-200 bg-white p-4 text-sm font-semibold text-[#122738] transition hover:border-blue-200 hover:bg-blue-50/50"
              >
                Check parts inventory
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  Review component quantities and history
                </span>
              </Link>
              <Link
                to="/attendance"
                className="rounded-2xl border border-slate-200 bg-white p-4 text-sm font-semibold text-[#122738] transition hover:border-blue-200 hover:bg-blue-50/50"
              >
                View attendance
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  See today's employee punches
                </span>
              </Link>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
