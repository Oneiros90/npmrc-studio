export function AmbientBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden -z-10"
    >
      <div
        className="absolute -top-40 -left-32 h-[540px] w-[540px] rounded-full blur-[120px] opacity-80"
        style={{ background: "var(--bg-aurora-1)" }}
      />
      <div
        className="absolute top-1/3 -right-28 h-[480px] w-[480px] rounded-full blur-[130px] opacity-75"
        style={{ background: "var(--bg-aurora-2)" }}
      />
      <div
        className="absolute -bottom-44 left-1/3 h-[500px] w-[500px] rounded-full blur-[130px] opacity-70"
        style={{ background: "var(--bg-aurora-3)" }}
      />
    </div>
  );
}
