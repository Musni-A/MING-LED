import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import toast from "react-hot-toast";

import { updateLightWatts } from "../../api/lightAPI";
import MovementDateField from "./MovementDateField";

const fieldClass =
  "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 " +
  "text-sm font-semibold transition-all duration-200 " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50 " +
  "motion-reduce:transition-none";

const primaryButton =
  `${buttonClass} bg-gradient-to-r from-[#122738] to-blue-600 text-white ` +
  "shadow-md shadow-blue-900/15 hover:-translate-y-0.5 hover:shadow-lg " +
  "hover:shadow-blue-900/20 active:translate-y-0 motion-reduce:transform-none";

const secondaryButton =
  `${buttonClass} border border-slate-200 bg-white text-slate-700 ` +
  "hover:border-blue-200 hover:bg-blue-50/60";

export default function UpdateForm({
  getWatt,
  setShowUpdateForm,
  selectedWattsId,
  arithType,
  selectedType,
  selectedWatts,
  fetchData,
}) {
  const [updateForm, setUpdateForm] = useState({});
  const [loading, setLoading] = useState(false);

  const selectWatt = selectedWatts.find((watts) => watts.watts === getWatt);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setUpdateForm((previous) => ({ ...previous, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const submittedParts = Object.fromEntries(
      Object.entries(updateForm).filter(([, value]) => String(value ?? "").trim() !== "")
    );

    if (Object.keys(submittedParts).length === 0) {
      toast.error("Enter a quantity for at least one part");
      return;
    }

    const numericValues = Object.values(submittedParts).map(Number);
    if (numericValues.some((value) => !Number.isFinite(value) || value < 0)) {
      toast.error("Enter valid non-negative numbers");
      return;
    }

    if (!numericValues.some((value) => value > 0)) {
      toast.error("Enter at least one quantity greater than zero");
      return;
    }

    const date = new FormData(event.currentTarget).get("date");
    setLoading(true);
    try {
      const response = await updateLightWatts({
        id: selectedWattsId,
        typeName: selectedType.typeName,
        parts: submittedParts,
        arithType,
        date,
      });
      await fetchData();
      toast.success(response.data.message || "Parts inventory updated.");
      setShowUpdateForm(false);
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.message ||
        "Could not update parts inventory.";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-busy={loading}
      className="space-y-5 p-4 sm:p-6"
    >
      <div className="rounded-2xl border border-blue-100 bg-linear-to-br from-blue-50/80 to-white p-4">
        <p className="text-sm font-semibold text-[#122738]">
          {arithType === "add" ? "Add components" : "Remove components"}
        </p>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          Enter the quantity for each part in this stock movement.
        </p>
      </div>

      <MovementDateField className={fieldClass} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {selectWatt.parts.map((part, index) => (
          <label key={index} htmlFor={`update-part-${index}`} className="block min-w-0">
            <span className="mb-1.5 flex items-center justify-between gap-2 text-sm font-medium text-slate-700">
              <span className="min-w-0 truncate">{part.partsName}</span>
              <span className="shrink-0 text-xs font-normal text-slate-500">
                Per unit: {part.quantity}
              </span>
            </span>
            <input
              id={`update-part-${index}`}
              className={fieldClass}
              type="number"
              placeholder={String(part.quantity)}
              name={part.partsName}
              value={updateForm[part.partsName] || ""}
              onChange={handleChange}
            />
          </label>
        ))}
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={() => setShowUpdateForm(false)}
          className={secondaryButton}
        >
          Cancel
        </button>
        <button type="submit" disabled={loading} className={primaryButton}>
          {loading ? (
            <>
              <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
              Updating…
            </>
          ) : (
            "Update parts"
          )}
        </button>
      </div>
    </form>
  );
}
