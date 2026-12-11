import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import DashboardLayout from './layouts/DashboardLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import OnboardingPage from './pages/OnboardingPage';
import DashboardPage from './pages/DashboardPage';
import ImportCenterPage from './pages/ImportCenterPage';
import ReconciliationWorkspacePage from './pages/ReconciliationWorkspacePage';
import AgentActivityPage from './pages/AgentActivityPage';
import DiscrepancyCenterPage from './pages/DiscrepancyCenterPage';
import ApprovalCenterPage from './pages/ApprovalCenterPage';
import HistoryPage from './pages/HistoryPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

function ProtectedRoute({ children, requireBusiness = true }) {
  const { user, activeBusiness, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        Loading PaisaProof session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (requireBusiness && !activeBusiness?.isOnboarded) {
    return <Navigate to="/onboarding" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute requireBusiness={false}>
                <OnboardingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="imports" element={<ImportCenterPage />} />
            <Route path="workspace" element={<ReconciliationWorkspacePage />} />
            <Route path="activity" element={<AgentActivityPage />} />
            <Route path="discrepancies" element={<DiscrepancyCenterPage />} />
            <Route path="approvals" element={<ApprovalCenterPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
