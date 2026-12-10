export default function DashboardLoading() {
  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6 animate-pulse">
      <div className="space-y-3">
        <div className="h-4 w-48 rounded-full bg-white/[0.06]" />
        <div className="h-10 w-72 rounded-xl bg-white/[0.08]" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel p-5 h-32 space-y-3">
            <div className="h-3 w-24 rounded bg-white/[0.06]" />
            <div className="h-8 w-20 rounded bg-white/[0.08]" />
            <div className="h-3 w-32 rounded bg-white/[0.05]" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="panel p-6 lg:col-span-5 h-72" />
        <div className="panel p-6 lg:col-span-7 h-72" />
      </div>
    </div>
  );
}
