export default function Loading() {
  return (
    <div className="grid gap-6">
      <div className="h-32 animate-pulse rounded-[28px] bg-white/5" />
      <div className="grid gap-6 md:grid-cols-3">
        <div className="h-48 animate-pulse rounded-[28px] bg-white/5" />
        <div className="h-48 animate-pulse rounded-[28px] bg-white/5" />
        <div className="h-48 animate-pulse rounded-[28px] bg-white/5" />
      </div>
    </div>
  );
}
