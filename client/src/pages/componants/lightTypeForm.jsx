import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Layers3, LoaderCircle, Plus, Save, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";

import { createLightType } from "../../api/lightTypeAPI";

const MotionForm = motion.form;

const inputClass =
  "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 " +
  "text-sm text-slate-900 outline-none placeholder:text-slate-400 " +
  "focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 " +
  "text-sm font-semibold transition-colors focus-visible:outline-2 " +
  "focus-visible:outline-offset-2 focus-visible:outline-blue-600 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButton =
  `${buttonClass} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

export default function LightTypeForm({ setTypeShowForm, fetchData }) {
  const [typeName, setTypeName] = useState("");
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const nextPartId = useRef(0);
  const saving = useRef(false);
  const reduceMotion = useReducedMotion();

  const rowMotion = {
    initial: reduceMotion ? false : { opacity: 0, y: -6 },
    animate: { opacity: 1, y: 0 },
    exit: reduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 },
    transition: { duration: reduceMotion ? 0 : 0.16, ease: "easeOut" },
  };

  function addPart() {
    const id = nextPartId.current++;
    setParts((previous) => [...previous, { id, partsName: "" }]);
    setError("");
  }

  function updatePart(id, partsName) {
    setParts((previous) =>
      previous.map((part) => (part.id === id ? { ...part, partsName } : part))
    );
    setError("");
  }

  function removePart(id) {
    setParts((previous) => previous.filter((part) => part.id !== id));
    setError("");
  }

  function closeForm() {
    if (!saving.current) setTypeShowForm(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving.current) return;

    const name = typeName.trim();
    const submittedParts = parts.map(({ partsName }) => ({
      partsName: partsName.trim(),
    }));

    if (!name) {
      setError("Enter a light type name.");
      return;
    }

    if (submittedParts.some((part) => !part.partsName)) {
      setError("Enter a name for each part or remove the empty row.");
      return;
    }

    saving.current = true;
    setLoading(true);
    setError("");

    let response;

    try {
      response = await createLightType({
        typeName: name,
        watts: null,
        parts: submittedParts,
      });
    } catch (err) {
      setError(
        err?.response?.data?.Msg ||
          err?.response?.data?.message ||
          "Could not save the light type. Please try again."
      );
      return;
    } finally {
      saving.current = false;
      setLoading(false);
    }

    toast.success(response?.data?.Msg || "Light type created.");
    setTypeShowForm(false);

    try {
      await fetchData();
    } catch {
      toast.error("Light type saved. Refresh the inventory to see it.");
    }
  }

  return (
    <MotionForm
      onSubmit={handleSubmit}
      aria-label="Create light type"
      aria-busy={loading}
      initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
      className="w-full min-w-0 max-w-xl rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl"
    >
      <header className="flex items-start justify-between gap-3 rounded-t-2xl bg-[#122738] p-4 text-white sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15">
            <Layers3 size={20} aria-hidden="true" />
          </span>

          <div>
            <h3 className="text-lg font-semibold">New light type</h3>
            <p className="mt-0.5 text-sm text-slate-200">
              Set up a product type and the parts used to build it.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={closeForm}
          disabled={loading}
          aria-label="Close light type form"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl
            text-slate-200 hover:bg-white/10 hover:text-white
            focus-visible:outline-2 focus-visible:outline-offset-2
            focus-visible:outline-white disabled:opacity-50"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>

      <fieldset disabled={loading} className="min-w-0 space-y-5 p-4 sm:p-5">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-[#122738]">
            Light type name
          </span>
          <input
            required
            name="typeName"
            value={typeName}
            onChange={(event) => {
              setTypeName(event.target.value);
              setError("");
            }}
            placeholder="e.g. Flood light"
            className={inputClass}
          />
        </label>

        <section aria-label="Product parts" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[#122738]">
              Parts{parts.length > 0 && <span className="ml-1.5 text-slate-500">({parts.length})</span>}
            </h4>

            <motion.button
              type="button"
              onClick={addPart}
              whileTap={reduceMotion || loading ? undefined : { scale: 0.97 }}
              className={secondaryButton}
            >
              <Plus size={16} aria-hidden="true" />
              Add part
            </motion.button>
          </div>

          <AnimatePresence initial={false} mode="popLayout">
            {parts.length === 0 ? (
              <motion.p
                key="empty"
                {...rowMotion}
                className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-sm text-slate-600"
              >
                Select <strong>Add part</strong> to list the components for this light type.
              </motion.p>
            ) : (
              parts.map((part, index) => (
                <motion.div
                  key={part.id}
                  {...rowMotion}
                  layout={reduceMotion ? false : "position"}
                  className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-200 text-xs font-semibold text-slate-700"
                  >
                    {index + 1}
                  </span>

                  <input
                    required
                    name="partsName"
                    aria-label={`Part ${index + 1} name`}
                    value={part.partsName}
                    onChange={(event) => updatePart(part.id, event.target.value)}
                    placeholder="Enter part name"
                    className={`${inputClass} flex-1`}
                  />

                  <button
                    type="button"
                    onClick={() => removePart(part.id)}
                    aria-label={`Remove part ${index + 1}`}
                    title="Remove part"
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl
                      text-slate-500 hover:bg-rose-50 hover:text-rose-700
                      focus-visible:outline-2 focus-visible:outline-rose-600"
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </motion.div>
              ))
            )}
          </AnimatePresence>
        </section>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
          >
            {error}
          </p>
        )}

        <footer className="grid gap-2 border-t border-slate-200 pt-4 sm:flex sm:justify-end">
          <button type="button" onClick={closeForm} className={secondaryButton}>
            Cancel
          </button>

          <motion.button
            type="submit"
            whileTap={reduceMotion || loading ? undefined : { scale: 0.97 }}
            className={`${buttonClass} bg-gradient-to-r from-[#122738] to-[#2563eb] text-white hover:from-[#183a4d] hover:to-[#1d4ed8]`}
          >
            {loading ? (
              <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <Save size={16} aria-hidden="true" />
            )}
            {loading ? "Saving…" : "Save light type"}
          </motion.button>
        </footer>
      </fieldset>
    </MotionForm>
  );
}
