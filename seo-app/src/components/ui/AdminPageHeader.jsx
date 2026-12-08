export default function AdminPageHeader({ icon: Icon, eyebrow, title, description }) {
  return (
    <header className="relative isolate mb-7 overflow-hidden rounded-2xl border border-teal-100 bg-gradient-to-br from-white via-blue-50/60 to-teal-50/60 p-5 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 sm:p-6">
      <div
        aria-hidden="true"
        className="absolute -right-10 -top-14 -z-10 h-40 w-40 rounded-full border-[22px] border-blue-100/50 dark:border-teal-900/40"
      />
      <div className="flex items-center gap-4">
        <span className="shrink-0 rounded-2xl bg-teal-100 p-3 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
          <Icon size={22} />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-300">
            {eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {title}
          </h1>
          {description && (
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              {description}
            </p>
          )}
        </div>
      </div>
    </header>
  );
}
