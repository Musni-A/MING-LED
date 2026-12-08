export default function BrandLogo({
  inverse = false,
  subtitle = "LED SYSTEMS",
  className = "",
}) {
  const nameClass = inverse ? "text-white" : "text-[#122738]";
  const subtitleClass = inverse ? "text-blue-200" : "text-blue-700";

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <span
        aria-hidden="true"
        className="flex h-12 w-12 p-2 shrink-0 items-end justify-center gap-1 rounded-xl bg-white shadow-sm shadow-blue-950/10 ring-1 ring-white/70"
      >
        <span className="h-8 w-2.5 rounded-full bg-[#e8192c]" />
        <span className="h-5 w-2.5 rounded-full bg-[#f5c800]" />
        <span className="h-8 w-2.5 rounded-full bg-[#0f4494]" />
      </span>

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
