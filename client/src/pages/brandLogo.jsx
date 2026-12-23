export default function BrandLogo({
  inverse = false,
  subtitle = "LED SYSTEMS",
  className = "",
}) {
  const nameClass = inverse ? "text-white" : "text-[#001739]";
  const subtitleClass = inverse ? "text-blue-200" : "text-blue-700";

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <img src="/ming.svg" alt="" width="48" height="48" className="shrink-0" />

      <span>
        <span className={`block text-2xl font-extrabold leading-none tracking-[0.16em] ${nameClass}`}>
          MING
        </span>
        <span className={`mt-1 block text-[0.6rem] font-semibold tracking-[0.22em] ${subtitleClass}`}>
          {subtitle}
        </span>
      </span>
    </div>
  );
}
