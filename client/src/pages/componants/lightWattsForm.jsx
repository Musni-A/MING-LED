import { useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { LoaderCircle, Package, Save, X, Zap } from "lucide-react";
import toast from "react-hot-toast";

import { createLightWatts } from "../../api/lightAPI";

const MotionForm = motion.form;

const EMPTY_FORM = {
  typeName: "",
  watts: "",
  parts: [],
};

const inputClass =
  "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 " +
  "text-sm font-semibold transition-colors focus-visible:outline " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50";

export default function LightWatts({
  showForm,
  setShowForm,
  fetchData,
  lightTypes = [],
}) {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const reduceMotion = useReducedMotion();

  function closeForm() {
    if (saving.current) return;

    setFormData(EMPTY_FORM);
    setError("");
    setShowForm(false);
  }

  function handleTypeSelect(event) {
    const type = lightTypes.find(
      (item) => item.typeName === event.target.value
    );

    setFormData((previous) => ({
      ...previous,
      typeName: type?.typeName ?? "",
      parts: (type?.parts ?? []).map((part) => ({
        partsName: part.partsName || part.name || "",
        quantity: "",
      })),
    }));
    setError("");
  }

  function updateQuantity(index, quantity) {
    setFormData((previous) => ({
      ...previous,
      parts: previous.parts.map((part, partIndex) =>
        partIndex === index ? { ...part, quantity } : part
      ),
    }));
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving.current) return;

    const watts = formData.watts.trim();

    if (!formData.typeName || !watts) {
      setError("Select a product type and enter a wattage.");
      return;
    }

    const parts = formData.parts.map(({ partsName, quantity }) => ({
      partsName,
      quantity: quantity === "" ? "0" : quantity,
    }));

    const invalidQuantity = parts.some(({ quantity }) => {
      const count = Number(quantity);
      return !Number.isSafeInteger(count) || count < 0;
    });

    if (invalidQuantity) {
      setError("Enter a whole number of zero or more for each part.");
      return;
    }

    saving.current = true;
    setLoading(true);
    setError("");

    try {
      await createLightWatts({
        typeName: formData.typeName,
        watts,
        parts,
      });
    } catch (err) {
      setError(
        err?.response?.data?.Msg ||
          err?.response?.data?.message ||
          "Could not save the watt variant. Please try again."
      );
      return;
    } finally {
      saving.current = false;
      setLoading(false);
    }

    toast.success(`${watts} variant created.`);
    closeForm();

    try {
      await fetchData();
    } catch {
      toast.error("Variant saved. Refresh the inventory to see it.");
    }
  }

  if (!showForm) return null;

  return (
    
    <MotionForm
      onSubmit={handleSubmit}
      aria-label="Create watt variant"
      aria-busy={loading}
      initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
      className="w-full min-w-0 max-w-xl rounded-2xl border border-slate-200
        bg-white text-slate-900 shadow-xl"
    >
      <header className="flex items-start justify-between gap-3 rounded-t-2xl bg-[#122738] p-4 text-white sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15">
            <Zap size={20} aria-hidden="true" />
          </span>

          <div>
            <h3 className="text-lg font-semibold">New watt variant</h3>
            <p className="mt-0.5 text-sm text-slate-200">
              Choose a light type and enter its starting stock.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={closeForm}
          disabled={loading}
          aria-label="Close watt variant form"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl
            text-slate-200 hover:bg-white/10 hover:text-white
            focus-visible:outline focus-visible:outline-2
            focus-visible:outline-offset-2 focus-visible:outline-white
            disabled:opacity-50"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>

      <fieldset disabled={loading} className="min-w-0 space-y-5 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <label className="block min-w-0">
            <span className="mb-1.5 block text-sm font-semibold text-[#122738]">
              Product type
            </span>

            <select
              required
              name="typeName"
              value={formData.typeName}
              onChange={handleTypeSelect}
              className={inputClass}
            >
              <option value="">Select a product type</option>

              {lightTypes.map((type) => (
                <option key={type._id} value={type.typeName}>
                  {type.typeName}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0">
            <span className="mb-1.5 block text-sm font-semibold text-[#122738]">
              Wattage
            </span>

            <input
              required
              type="text"
              name="watts"
              value={formData.watts}
              onChange={(event) => {
                const watts = event.target.value;
                setFormData((previous) => ({ ...previous, watts }));
                setError("");
              }}
              placeholder="e.g. 9W"
              className={inputClass}
            />
          </label>
        </div>

        <section aria-label="Starting parts stock" className="space-y-3">
          <h4 className="text-sm font-semibold text-[#122738]">
            Starting parts stock
          </h4>

          {formData.parts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center">
              <Package
                size={21}
                aria-hidden="true"
                className="mx-auto mb-2 text-slate-500"
              />
              <p className="text-sm text-slate-600">
                {lightTypes.length === 0
                  ? "Create a light type before adding a watt variant."
                  : formData.typeName
                    ? "This product type has no configured parts."
                    : "Select a product type to see its parts."}
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-600">
                Leave a quantity blank to start that part at zero.
              </p>

              <ul key={formData.typeName} className="space-y-2">
                {formData.parts.map((part, index) => (
                  <motion.li
                    key={index}
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: reduceMotion ? 0 : 0.18,
                      delay: reduceMotion ? 0 : Math.min(index, 4) * 0.035,
                      ease: "easeOut",
                    }}
                    className="grid grid-cols-[minmax(0,1fr)_6rem] items-center
                      gap-3 rounded-xl border border-slate-200 bg-slate-50
                      p-2.5 sm:grid-cols-[minmax(0,1fr)_8rem]"
                  >
                    <span className="min-w-0 break-words pl-1 text-sm font-medium text-slate-800">
                      {part.partsName || `Part ${index + 1}`}
                    </span>

                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      aria-label={`Starting quantity for ${part.partsName || `part ${index + 1}`}`}
                      value={part.quantity}
                      onChange={(event) =>
                        updateQuantity(index, event.target.value)
                      }
                      placeholder="0"
                      className={`${inputClass} text-right tabular-nums`}
                    />
                  </motion.li>
                ))}
              </ul>
            </>
          )}
        </section>

        {error && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        )}

        <footer className="grid gap-2 border-t border-slate-200 pt-4 sm:flex sm:justify-end">
          <button
            type="button"
            onClick={closeForm}
            className={`${buttonClass} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
          >
            Cancel
          </button>

          <motion.button
            type="submit"
            disabled={loading || !formData.typeName || !formData.watts.trim()}
            whileTap={reduceMotion || loading ? undefined : { scale: 0.97 }}
            className={`${buttonClass} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white hover:from-[#183a4d] hover:to-[#1d4ed8]`}
          >
            {loading ? (
              <LoaderCircle
                size={16}
                className="motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Save size={16} aria-hidden="true" />
            )}
            {loading ? "Saving…" : "Save watt variant"}
          </motion.button>
        </footer>
      </fieldset>
    </MotionForm>
  );
}
