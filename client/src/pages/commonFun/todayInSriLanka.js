const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayInSriLanka() {
  const values = Object.fromEntries(
    calendar.formatToParts(new Date()).map(({ type, value }) => [type, value])
  );
  return `${values.year}-${values.month}-${values.day}`;
}
