import {Activity, History, LayoutDashboard, LogIn, LogOut, X} from 'lucide-react';
import {VariAIntLensLogo} from './VariAIntLensLogo';

export type AppView = 'dashboard' | 'analysis' | 'history';

interface SidebarProps {
  isOpen: boolean;
  activeView: AppView;
  savedCasesCount: number;
  userDisplayName: string | null;
  userEmail: string | null;
  isSignedIn: boolean;
  onSelectDashboard: () => void;
  onSelectAnalysis: () => void;
  onSelectHistory: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

export function Sidebar({
  isOpen,
  activeView,
  savedCasesCount,
  userDisplayName,
  userEmail,
  isSignedIn,
  onSelectDashboard,
  onSelectAnalysis,
  onSelectHistory,
  onSignIn,
  onSignOut,
  onClose,
}: SidebarProps) {
  return (
    <>
      {/* Backdrop overlay on mobile / tablet */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="no-print fixed inset-0 z-40 bg-slate-950/35 transition-opacity lg:hidden"
        />
      )}

      <aside
        aria-label="Workspace navigation"
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <button
            type="button"
            onClick={onSelectDashboard}
            className="inline-flex cursor-pointer items-center gap-2.5 text-base font-semibold tracking-tight text-[#0F172A] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <VariAIntLensLogo className="h-7 w-7 shrink-0 object-contain" />
            <span>
              Vari<span className="text-[#2563EB]">(AI)</span>ntLens
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={onSelectDashboard}
              aria-current={activeView === 'dashboard' ? 'page' : undefined}
              className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                activeView === 'dashboard'
                  ? 'bg-blue-50 text-[#2563EB]'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">Dashboard</span>
            </button>

            <button
              type="button"
              onClick={onSelectAnalysis}
              aria-current={activeView === 'analysis' ? 'page' : undefined}
              className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                activeView === 'analysis'
                  ? 'bg-blue-50 text-[#2563EB]'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">Analysis Workflow</span>
            </button>

            <button
              type="button"
              onClick={onSelectHistory}
              aria-current={activeView === 'history' ? 'page' : undefined}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                activeView === 'history'
                  ? 'bg-blue-50 text-[#2563EB]'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Case History</span>
              </span>
              {isSignedIn && savedCasesCount > 0 && (
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {savedCasesCount}
                </span>
              )}
            </button>
          </div>
        </nav>

        {/* Account & Footer */}
        <div className="border-t border-slate-200 p-3 space-y-2">
          {isSignedIn ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-900">
                  {userDisplayName || 'Signed in'}
                </p>
                {userEmail && (
                  <p className="truncate font-mono text-[10px] text-slate-500">
                    {userEmail}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="flex w-full cursor-pointer items-center justify-center gap-2 border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              Sign in with Google
            </button>
          )}
          <div className="px-2 text-[11px] text-slate-500">
            Multi-Agent ACMG Studio
          </div>
        </div>
      </aside>
    </>
  );
}
