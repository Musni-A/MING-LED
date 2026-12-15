import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export default function StockDialog({ title, wide = false, busy = false, onClose, children }) {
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
            className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-blue-50 hover:text-blue-800 disabled:opacity-40"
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
