import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Menu, X } from 'lucide-react';
import { VarkyroLogo } from './VarkyroLogo';
import { api, AuthUser } from '../lib/api';
import {
  fetchFirestoreNotifications,
  markFirestoreNotificationRead,
} from '../lib/firebase';

export type AppView =
  | 'landing'
  | 'home'
  | 'hub'
  | 'software'
  | 'ai-model'
  | 'data'
  | 'verify-hub'
  | 'auth'
  | 'readiness';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  user: AuthUser | null;
  onSignOut: () => void;
}

interface UnifiedNotification {
  id: string;
  source: 'postgres' | 'firestore';
  title: string;
  message: string;
  read: boolean;
  linkTarget?: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  user,
  onSignOut,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<UnifiedNotification[]>([]);

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'landing', label: 'Overview' },
    { id: 'home', label: 'Home' },
    { id: 'hub', label: 'Service Hub' },
    { id: 'software', label: 'Software' },
    { id: 'ai-model', label: 'AI Models' },
    { id: 'data', label: 'Data' },
    { id: 'verify-hub', label: 'Verify & Certs' },
    { id: 'readiness', label: 'Setup' },
  ];

  const loadNotifications = useCallback(async () => {
    if (!user || user.isDemo) {
      setNotifications([]);
      return;
    }
    const items: UnifiedNotification[] = [];
    try {
      const pgRes = await api.getNotifications();
      if (Array.isArray(pgRes?.notifications)) {
        for (const n of pgRes.notifications) {
          items.push({
            id: String(n.id),
            source: 'postgres',
            title: String(n.title || 'Update'),
            message: String(n.message || ''),
            read: Boolean(n.read),
            linkTarget: n.link_target ? String(n.link_target) : undefined,
          });
        }
      }
    } catch {
      // PostgreSQL may not be configured yet
    }

    if (user.provider === 'firebase') {
      try {
        const fbList = await fetchFirestoreNotifications(user.uid);
        for (const n of fbList) {
          items.push({
            id: n.id,
            source: 'firestore',
            title: n.title,
            message: n.message,
            read: n.read,
            linkTarget: n.linkTarget,
          });
        }
      } catch {
        // Ignore if user has zero Firestore notification docs yet
      }
    }
    setNotifications(items);
  }, [user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (item: UnifiedNotification) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id && n.source === item.source ? { ...n, read: true } : n))
    );
    try {
      if (item.source === 'postgres') {
        await api.markNotificationRead(item.id);
      } else {
        await markFirestoreNotificationRead(item.id);
      }
    } catch {
      // Ignore transient mark-read failures
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onNavigate('landing');
          }}
          className="text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 rounded shrink-0"
        >
          <VarkyroLogo variant="dark" showTagline={false} size="sm" />
        </button>

        {/* Zone 2: Single-Line Navigation */}
        <nav className="hidden lg:flex items-center gap-4 xl:gap-5 text-sm font-medium text-slate-600">
          {navItems.map((item) => {
            const active = currentView === item.id;
            const activeClasses =
              item.id === 'ai-model'
                ? 'text-violet-700 border-violet-600 font-semibold'
                : item.id === 'data'
                  ? 'text-emerald-700 border-emerald-600 font-semibold'
                  : 'text-blue-700 border-blue-600 font-semibold';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? activeClasses
                    : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary CTA / Auth & Mobile Menu */}
        <div className="flex items-center gap-2.5 shrink-0">
          {user ? (
            <>
              {!user.isDemo && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      if (!notifOpen) void loadNotifications();
                    }}
                    aria-label="Notifications"
                    className="relative p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-xl z-50 overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">Notifications</span>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs text-slate-400 hover:text-slate-700"
                        >
                          Close
                        </button>
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                        {notifications.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-slate-500">
                            No notifications yet.
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={`${n.source}-${n.id}`}
                              className={`px-4 py-3 text-xs space-y-1 ${
                                n.read ? 'bg-white' : 'bg-blue-50/50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-semibold text-slate-900">{n.title}</span>
                                {!n.read && (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkRead(n)}
                                    title="Mark as read"
                                    className="text-blue-600 hover:text-blue-800 shrink-0"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <p className="text-slate-600 leading-relaxed">{n.message}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onSignOut}
                className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 rounded-lg hover:from-blue-700 hover:to-violet-700 transition-all whitespace-nowrap shrink-0 shadow-sm"
              >
                {user.isDemo ? 'Exit Demo' : `Sign Out (${user.displayName.split(' ')[0]})`}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 rounded-lg hover:from-blue-700 hover:to-violet-700 transition-all whitespace-nowrap shrink-0 shadow-sm"
            >
              Login / Join
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Tablet / Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-6 py-3 space-y-1">
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`block w-full text-left px-3 py-2 rounded-lg text-sm font-medium ${
                  active ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
