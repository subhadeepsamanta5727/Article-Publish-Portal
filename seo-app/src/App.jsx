import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { Toaster } from "react-hot-toast";
import {
  AuthProvider,
  LoginPage,
  RegisterPage,
  useAuth,
} from "./features/auth";
import { ArticleEditorPage, CheckoutPage, CreateArticlePage } from "./features/articles";
import UserArticlesPage from "./pages/UserArticlesPage";
import PaymentHistoryPage from "./pages/PaymentHistoryPage";
import { AdminPackagesPage, AdminPage, AdminPublishersPage } from "./features/admin";
import AdminTestimonialsPage from "./pages/AdminTestimonialsPage";
import AdminMediaPartnersPage from "./pages/AdminMediaPartnersPage";
import { DashboardPage } from "./features/dashboard";
import { AppShell, ThemeProvider } from "./shared";
import LandingPage from "./pages/LandingPage";
import LegalPage from "./pages/LegalPage";
import PrivacyPolicyPage from "./pages/PrivacyPolicyPage";
import TermsOfServicePage from "./pages/TermsOfServicePage";
import PaymentPolicyPage from "./pages/PaymentPolicyPage";
import ContactPage from "./pages/ContactPage";

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <div className="grid min-h-screen place-items-center text-slate-500">
        Loading ReleaseMYPR…
      </div>
    );
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== "admin")
    return <Navigate to="/dashboard" replace />;
  return children;
}

function GuestRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/dashboard" replace /> : children;
}

function RedirectHandler({ children }) {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirect = location.pathname === "/" ? searchParams.get("redirect") : null;

  if (redirect && redirect.startsWith("/") && !redirect.startsWith("//")) {
    const target = new URL(redirect, window.location.origin);
    searchParams.forEach((value, key) => {
      if (key !== "redirect") target.searchParams.set(key, value);
    });
    return <Navigate to={`${target.pathname}${target.search}`} replace />;
  }

  return children;
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <RedirectHandler>
          <Routes>
            <Route
              path="/"
              element={
                <GuestRoute>
                  <LandingPage />
                </GuestRoute>
              }
            />
            <Route
              path="/login"
              element={
                <GuestRoute>
                  <LoginPage />
                </GuestRoute>
              }
            />
            <Route
              path="/register"
              element={
                <GuestRoute>
                  <RegisterPage />
                </GuestRoute>
              }
            />
            <Route path="/legal" element={<LegalPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms-of-service" element={<TermsOfServicePage />} />
            <Route path="/payment-policy" element={<PaymentPolicyPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/articles/new" element={<CreateArticlePage />} />
              <Route path="/articles/drafts" element={<UserArticlesPage mode="draft" />} />
              <Route path="/articles/my" element={<UserArticlesPage mode="my" />} />
              <Route path="/payments" element={<PaymentHistoryPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route
                path="/articles/:articleId"
                element={<ArticleEditorPage />}
              />
              <Route path="/admin" element={<Navigate to="/dashboard" replace />} />
              <Route path="/admin/dashboard" element={<Navigate to="/dashboard" replace />} />
              <Route path="/admin/review" element={<ProtectedRoute adminOnly><AdminPage /></ProtectedRoute>} />
              <Route
                path="/admin/packages"
                element={
                  <ProtectedRoute adminOnly>
                    <AdminPackagesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/publishers"
                element={
                  <ProtectedRoute adminOnly>
                    <AdminPublishersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/testimonials"
                element={
                  <ProtectedRoute adminOnly>
                    <AdminTestimonialsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/media-partners"
                element={
                  <ProtectedRoute adminOnly>
                    <AdminMediaPartnersPage />
                  </ProtectedRoute>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          </RedirectHandler>
          <Toaster position="top-right" gutter={12} />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
