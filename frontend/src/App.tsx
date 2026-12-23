import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, type Location } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { ButtonLink } from "./components/Button";
import { Page } from "./components/Page";
import { Empty, Loading } from "./components/States";
import { ActivityPage } from "./features/activity/ActivityPage";
import { AdminPage } from "./features/admin/AdminPage";
import { AnalyticsPage } from "./features/analytics/AnalyticsPage";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginPage } from "./features/auth/LoginPage";
import { HomePage } from "./features/home/HomePage";
import { KpiPage } from "./features/kpi/KpiPage";
import { NotificationsPage } from "./features/notifications/NotificationsPage";
import { ProfilePage } from "./features/profile/ProfilePage";
import { ReportsPage } from "./features/reports/ReportsPage";
import { EditRecordPage, NewRecordPage } from "./features/research/RecordFormPage";
import { ResearchListPage } from "./features/research/ResearchListPage";
import { SubmissionDetailPage } from "./features/submissions/SubmissionDetailPage";
import { ValidationQueuePage } from "./features/validation/ValidationQueuePage";
import { ApiError } from "./lib/api";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A 401 or 403 will not resolve by asking again.
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return failureCount < 2;
      },
    },
  },
});

/**
 * Route guards keep the interface honest about what a role can reach. They are
 * NOT the authorization: every one of these views calls an API that enforces
 * the same rule server-side. ARAMS 1.0's failure was having only this half.
 */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, ended } = useAuth();
  const location = useLocation();

  if (loading) return <Restoring />;
  // Whoever signs in after a deliberate sign-out starts at their own Home.
  if (!user) return <Navigate to="/login" replace state={ended === "signed-out" ? null : { from: location }} />;

  return <>{children}</>;
}

function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const from = (useLocation().state as { from?: Location } | null)?.from;

  if (loading) return <Restoring />;
  if (user) return <Navigate to={from ? { pathname: from.pathname, search: from.search } : "/"} replace />;

  return <>{children}</>;
}

function Restoring() {
  return (
    <div className="shell">
      <Loading label="Opening ARAMS" />
    </div>
  );
}

function NotFoundPage() {
  return (
    <Page title="Page not found">
      <Empty title="There is nothing at this address" action={<ButtonLink to="/">Go to Home</ButtonLink>}>
        The link may be old, or part of it may be missing.
      </Empty>
    </Page>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route
              path="/login"
              element={
                <RedirectIfAuthed>
                  <LoginPage />
                </RedirectIfAuthed>
              }
            />

            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<HomePage />} />
              <Route path="validation" element={<ValidationQueuePage />} />
              <Route path="research" element={<ResearchListPage />} />
              <Route path="research/new" element={<NewRecordPage />} />
              <Route path="research/:id/edit" element={<EditRecordPage />} />
              <Route path="submissions/:id" element={<SubmissionDetailPage />} />
              <Route path="kpi" element={<KpiPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="admin" element={<AdminPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="activity" element={<ActivityPage />} />
              <Route path="audit" element={<Navigate to="/activity" replace />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
