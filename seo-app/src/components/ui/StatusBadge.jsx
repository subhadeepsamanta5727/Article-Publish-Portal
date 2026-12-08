const labels = {
  draft: "Draft",
  payment_pending: "Payment pending",
  writing: "Writing",
  submitted: "Submitted",
  pending: "Pending",
  delivered: "Delivered",
  Failed: "Failed",
  paid: "Paid",
  failed: "Failed",
};
const colors = {
  draft: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  payment_pending: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  writing: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  submitted: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  pending: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  delivered: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  Failed: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
  paid: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  failed: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
};
export default function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${colors[status] || colors.draft}`}
    >
      {labels[status] || status}
    </span>
  );
}
