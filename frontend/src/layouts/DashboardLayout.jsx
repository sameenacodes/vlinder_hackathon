import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Upload,
  Bot,
  Activity,
  AlertTriangle,
  ShieldCheck,
  History,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  Cpu,
  Building2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/imports', label: 'Import Center', icon: Upload },
  { to: '/workspace', label: 'AI Reconciliation', icon: Bot },
  { to: '/activity', label: 'Agent Activity', icon: Activity },
  { to: '/discrepancies', label: 'Discrepancies', icon: AlertTriangle },
  { to: '/approvals', label: 'Approval Center', icon: ShieldCheck },
  { to: '/history', label: 'Run History', icon: History },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function DashboardLayout() {
  const { user, activeBusiness, agentRuntime, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isLiveLlm = agentRuntime?.mode === 'LIVE_LLM';

  return (
    <div className="min-h-screen flex bg-slate-50">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Deep Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-navy-900 text-slate-100 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5 border-b border-navy-700">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center font-bold text-white shadow-sm">
              ₹
            </div>
            <div>
              <div className="font-bold text-base tracking-tight text-white">PaisaProof</div>
              <div className="text-[11px] text-blue-300 font-medium">Autonomous Recon Agent</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Active Business Context */}
        <div className="px-4 py-3 border-b border-navy-800 bg-navy-950/40">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
            <span className="font-medium text-white truncate">
              {activeBusiness?.name || 'No Business'}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="px-2 py-0.5 rounded bg-navy-800 text-blue-200 font-semibold">
              Role: {activeBusiness?.role || 'USER'}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${
                isLiveLlm ? 'bg-emerald-900/70 text-emerald-300' : 'bg-amber-900/70 text-amber-300'
              }`}
            >
              <Cpu className="w-3 h-3" aria-hidden="true" />
              {isLiveLlm ? agentRuntime.provider.toUpperCase() : 'DEMO AGENT'}
            </span>
          </div>
        </div>

        {/* Navigation */}
        <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition min-h-[40px] ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-sm border-l-4 border-white'
                        : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                      {isActive && <span className="visually-hidden"> (current page)</span>}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* User Footer */}
        <div className="p-4 border-t border-navy-800 bg-navy-950/30">
          <div className="text-xs font-semibold text-white truncate">{user?.name}</div>
          <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-navy-800 hover:bg-navy-700 text-slate-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex items-center justify-center p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="text-sm text-slate-600 hidden sm:block">
              Tenant Isolation Active:{' '}
              <span className="font-semibold text-slate-900">{activeBusiness?.name}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className={`px-2.5 py-1 rounded-full font-semibold border ${
                isLiveLlm
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {isLiveLlm
                ? `Live LLM: ${agentRuntime.provider} (${agentRuntime.model})`
                : 'Deterministic Demo Agent Mode'}
            </span>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
