import { FilePlus2, FileText, Globe2, Images, LayoutDashboard, LogOut, Menu, MessageSquareQuote, Moon, PackagePlus, Receipt, ShieldCheck, Sun, X } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import Footer from "./Footer";
import { getMyArticles } from "../../services/articleService";
import logo from "../../assets/rmp-logo.png";

const linkClass = ({ isActive }) => `group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-all duration-200 ${
  isActive
    ? "border-teal-200 bg-gradient-to-r from-teal-50 to-blue-50 font-semibold text-teal-800 shadow-sm dark:border-teal-900 dark:from-teal-950/60 dark:to-slate-900 dark:text-teal-200"
    : "border-transparent font-medium text-slate-600 hover:border-slate-200 hover:bg-white/80 hover:text-slate-900 dark:text-slate-300 dark:hover:border-slate-800 dark:hover:bg-slate-900"
}`;

export default function AppShell() {
  const { user, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [articleCounts, setArticleCounts] = useState({ total: 0, draft: 0, my: 0 });
  useEffect(() => { if (user?.role !== "admin") getMyArticles().then((r) => { const articles = r.data || []; setArticleCounts({ total: articles.length, draft: articles.filter((a) => ["draft", "writing", "payment_pending"].includes(a.status)).length, my: articles.filter((a) => ["submitted", "pending", "delivered", "Failed"].includes(a.status)).length }); }).catch(() => {}); }, [user]);
  const closeMenu = () => setMenuOpen(false);
  const countBadge = (count) => (
    <span className="ml-auto min-w-7 rounded-full bg-slate-100 px-2 py-0.5 text-center text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
      {count}
    </span>
  );
  const navigation = (
    <nav aria-label="Primary navigation" className="space-y-6">
      <div>
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
          Workspace
        </p>
        <div className="space-y-1">
          <NavLink className={linkClass} to="/dashboard" onClick={closeMenu}>
            <LayoutDashboard size={18} />
            Dashboard
            {countBadge(articleCounts.total)}
          </NavLink>
          {user?.role !== "admin" && (
            <>
              <NavLink className={linkClass} to="/articles/my" onClick={closeMenu}>
                <FileText size={18} />
                My articles
                {countBadge(articleCounts.my)}
              </NavLink>
              <NavLink className={linkClass} to="/articles/drafts" onClick={closeMenu}>
                <FileText size={18} />
                Draft articles
                {countBadge(articleCounts.draft)}
              </NavLink>
              <NavLink className={linkClass} to="/articles/new" onClick={closeMenu}>
                <FilePlus2 size={18} />
                New article
              </NavLink>
            </>
          )}
        </div>
      </div>
      {user?.role === "admin" && (
        <div>
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Management
          </p>
          <div className="space-y-1">
            <NavLink className={linkClass} to="/admin/review" onClick={closeMenu}>
              <ShieldCheck size={18} />
              Review desk
            </NavLink>
            <NavLink className={linkClass} to="/admin/packages" onClick={closeMenu}>
              <PackagePlus size={18} />
              Packages &amp; pricing
            </NavLink>
            <NavLink className={linkClass} to="/admin/publishers" onClick={closeMenu}>
              <Globe2 size={18} />
              Individual publishers
            </NavLink>
          </div>
        </div>
      )}
      {user?.role === "admin" && (
        <div>
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Settings
          </p>
          <div className="space-y-1">
            <NavLink className={linkClass} to="/admin/media-partners" onClick={closeMenu}>
              <Images size={18} />
              Scrolling media
            </NavLink>
            <NavLink className={linkClass} to="/admin/testimonials" onClick={closeMenu}>
              <MessageSquareQuote size={18} />
              Testimonials
            </NavLink>
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
          Account
        </p>
        <NavLink className={linkClass} to="/payments" onClick={closeMenu}>
          <Receipt size={18} />
          Payment history
        </NavLink>
      </div>
    </nav>
  );
  const initials = user?.name?.trim()?.slice(0, 1).toUpperCase() || "U";
  const account = (
    <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
      <button
        onClick={toggleTheme}
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        aria-pressed={theme === "dark"}
        className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-teal-50 hover:text-teal-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-teal-200"
      >
        <span>{theme === "dark" ? "Dark mode" : "Light mode"}</span>
        <span
          aria-hidden="true"
          className={`relative flex h-6 w-11 items-center rounded-full transition-colors duration-300 ${
            theme === "dark" ? "bg-teal-600" : "bg-slate-300 dark:bg-slate-700"
          }`}
        >
          <span
            className={`absolute left-0.5 grid h-5 w-5 place-items-center rounded-full bg-white text-amber-500 shadow-sm transition-transform duration-300 ${
              theme === "dark" ? "translate-x-5 text-teal-700" : "translate-x-0"
            }`}
          >
            {theme === "dark" ? <Moon size={12} /> : <Sun size={12} />}
          </span>
        </span>
      </button>
      <div className="mt-2 flex min-w-0 items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-blue-600 text-sm font-bold text-white shadow-sm">
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
            {user?.name}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {user?.email}
          </p>
        </div>
      </div>
      <button
        onClick={signOut}
        className="mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
      >
        <LogOut size={18} />
        Sign out
      </button>
    </div>
  );
  const brand = (
    <div className="rounded-2xl border border-teal-100/80 bg-white/80 px-3 py-3 shadow-sm dark:border-slate-700 dark:bg-white">
      <img
        src={logo}
        alt="ReleaseMYPR"
        className="h-10 w-auto max-w-[190px] object-contain object-left"
      />
    </div>
  );

  return (
    <div className="min-h-screen md:flex">
      <header className="border-b border-teal-100/70 bg-white/90 p-4 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-950/90 md:hidden">
        <div className="flex items-center justify-between gap-3">
          {brand}
          <button
            className="rounded-xl border border-slate-200 p-2.5 text-slate-600 transition hover:bg-teal-50 hover:text-teal-800 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Toggle navigation"
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {menuOpen && (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-b from-white to-teal-50/50 p-3 dark:border-slate-800 dark:from-slate-950 dark:to-slate-900">
              {navigation}
            </div>
            {account}
          </div>
        )}
      </header>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 overflow-y-auto border-r border-teal-100/70 bg-gradient-to-b from-white via-white to-teal-50/70 p-4 dark:border-slate-800 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 md:flex md:flex-col">
        {brand}
        <div className="mt-7">{navigation}</div>
        <div className="mt-auto pt-6">{account}</div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col md:ml-64">
        <div className="flex-1 p-5 md:p-8">
          <Outlet />
        </div>
        <Footer />
      </main>
    </div>
  );
}
