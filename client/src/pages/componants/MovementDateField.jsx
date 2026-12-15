import { useId, useState } from "react";
import { todayInSriLanka } from "../commonFun/todayInSriLanka";

export default function MovementDateField({ className }) {
  const helpId = useId();
  const [today, setToday] = useState(todayInSriLanka);
  const [date, setDate] = useState("");
  const future = date > today;

  return (
    <div className="min-w-0">
      <label className="block min-w-0">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">
          Movement date (optional)
        </span>
        <input
          name="date"
          type="date"
          min="0001-01-01"
          max={today}
          onFocus={() => setToday(todayInSriLanka())}
          onChange={(event) => setDate(event.target.value)}
          aria-invalid={future}
          aria-describedby={helpId}
          className={`${className} min-w-0 aria-invalid:border-rose-600`}
        />
      </label>
      {future ? (
        <p id={helpId} role="alert" className="mt-1 text-sm text-rose-700">
          Movement date cannot be in the future. Choose today or an earlier date.
        </p>
      ) : (
        <p id={helpId} className="mt-1 text-xs text-slate-600">
          Leave blank for today in Sri Lanka. Stock updates as soon as you save.
        </p>
      )}
    </div>
  );
}
