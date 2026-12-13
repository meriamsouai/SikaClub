import { Navigate, Route, Routes } from "react-router-dom";
import { AdminShell } from "./components/AdminShell";
import { AppShell } from "./components/AppShell";
import { AdminRoute, GuestRoute, ProtectedRoute } from "./components/RouteGuards";
import { AddInvoicePage } from "./pages/AddInvoicePage";
import { AdminAdsPage } from "./pages/AdminAdsPage";
import { AdminAccountPage } from "./pages/AdminAccountPage";
import { AdminAvoirsPage } from "./pages/AdminAvoirsPage";
import { AdminAuditLogPage } from "./pages/AdminAuditLogPage";
import { AdminClientsPage } from "./pages/AdminClientsPage";
import { AdminClientDetailPage } from "./pages/AdminClientDetailPage";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AdminGiftsPage } from "./pages/AdminGiftsPage";
import { AdminInvoicesPage } from "./pages/AdminInvoicesPage";
import { AdminProductsPage } from "./pages/AdminProductsPage";
import { AdminPendingPage } from "./pages/AdminPendingPage";
import { AdminPointFollowUpCasesPage } from "./pages/AdminPointFollowUpCasesPage";
import { AdminRedemptionsPage } from "./pages/AdminRedemptionsPage";
import { AdminStaffPage } from "./pages/AdminStaffPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GiftsPage } from "./pages/GiftsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { LoginPage } from "./pages/LoginPage";
import { PointsHistoryPage } from "./pages/PointsHistoryPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { SignupPage } from "./pages/SignupPage";

export function App() {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/factures/nouvelle" replace />} />
          <Route path="/factures/nouvelle" element={<AddInvoicePage />} />
          <Route path="/historique" element={<HistoryPage />} />
          <Route path="/factures" element={<Navigate to="/historique" replace />} />
          <Route path="/points" element={<PointsHistoryPage />} />
          <Route path="/gagner-points" element={<Navigate to="/factures/nouvelle" replace />} />
          <Route path="/cadeaux" element={<GiftsPage />} />
          <Route path="/profil" element={<DashboardPage />} />
        </Route>
      </Route>
      <Route element={<AdminRoute />}>
        <Route element={<AdminShell />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/compte" element={<AdminAccountPage />} />
          <Route path="/admin/comptes-en-attente" element={<AdminPendingPage />} />
          <Route path="/admin/factures" element={<AdminInvoicesPage />} />
          <Route path="/admin/avoirs" element={<AdminAvoirsPage />} />
          <Route path="/admin/suivi-jetons" element={<AdminPointFollowUpCasesPage />} />
          <Route path="/admin/produits" element={<AdminProductsPage />} />
          <Route path="/admin/echanges" element={<AdminRedemptionsPage />} />
          <Route path="/admin/clients" element={<AdminClientsPage />} />
          <Route path="/admin/clients/:id" element={<AdminClientDetailPage />} />
          <Route path="/admin/classement" element={<Navigate to="/admin/clients" replace />} />
          <Route path="/admin/cadeaux" element={<AdminGiftsPage />} />
          <Route path="/admin/publicites" element={<AdminAdsPage />} />
          <Route path="/admin/equipe" element={<AdminStaffPage />} />
          <Route path="/admin/journal" element={<AdminAuditLogPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
