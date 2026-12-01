import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, firebaseSignOut } from './lib/firebase';
import { api, AuthUser, setAuthToken } from './lib/api';
import { DEMO_SAMPLE_LISTINGS } from './lib/demoData';
import { AppView, Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { HomePage } from './components/HomePage';
import { AuthScreen } from './components/AuthScreen';
import { ServiceHub } from './components/ServiceHub';
import { MarketplaceServiceWorkspace } from './components/MarketplaceServiceWorkspace';
import { VerificationCertificatesHub } from './components/VerificationCertificatesHub';
import { SystemReadinessView } from './components/SystemReadinessView';

function viewForMarketplace(type: 'software' | 'ai_model' | 'data'): AppView {
  if (type === 'ai_model') return 'ai-model';
  if (type === 'data') return 'data';
  return 'software';
}

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<'buy' | 'sell' | 'purchases'>('buy');
  const [marketplaceCategory, setMarketplaceCategory] = useState<string>('all');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [verifyHubTab, setVerifyHubTab] = useState<'reports' | 'certificates' | 'ai-services'>('reports');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          setAuthToken(idToken);
          const synced = await api.syncFirebaseSession(idToken, 'both');
          setUser(synced.user);
        } catch {
          setUser({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Member',
            emailVerified: fbUser.emailVerified,
            provider: 'firebase',
          });
        }
      }
    });
    return () => unsub();
  }, []);

  const openMarketplace = (
    type: 'software' | 'ai_model' | 'data',
    mode: 'buy' | 'sell' | 'purchases' = 'buy',
    category = 'all',
    listingId: string | null = null
  ) => {
    setWorkspaceMode(mode);
    setMarketplaceCategory(category);
    setSelectedListingId(listingId);
    setView(viewForMarketplace(type));
  };

  const handleOpenListing = async (listingId: string) => {
    const demoMatch = DEMO_SAMPLE_LISTINGS.find((item) => item.id === listingId);
    if (demoMatch) {
      openMarketplace(demoMatch.marketplace_type, 'buy', 'all', listingId);
      return;
    }
    try {
      const detail = await api.getListingDetail(listingId);
      openMarketplace(detail.listing.marketplace_type, 'buy', 'all', listingId);
    } catch {
      openMarketplace('software', 'buy', 'all', listingId);
    }
  };

  const handleStartDemo = async () => {
    try {
      const res = await api.startDemoSession();
      setAuthToken(res.token);
      setUser(res.user);
      setWorkspaceMode('buy');
      setMarketplaceCategory('all');
      setSelectedListingId(null);
      setView('hub');
    } catch {
      setView('auth');
    }
  };

  const handleSignOut = async () => {
    setAuthToken(null);
    setUser(null);
    try {
      await firebaseSignOut();
    } catch {
      // Ignore if signed in via server session token or demo sandbox
    }
    setView('landing');
  };

  const handleNavigate = (next: AppView) => {
    if (next === 'software' || next === 'ai-model' || next === 'data') {
      setWorkspaceMode('buy');
      setMarketplaceCategory('all');
      setSelectedListingId(null);
    }
    if (next === 'verify-hub') {
      setVerifyHubTab('reports');
    }
    setView(next);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        currentView={view}
        onNavigate={handleNavigate}
        user={user}
        onSignOut={handleSignOut}
      />

      {user?.isDemo && (
        <div className="bg-[#0B1736] text-sky-100 border-b border-sky-400/30">
          <div className="max-w-[1440px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 font-bold text-sky-200 uppercase tracking-wider text-[10px]">
                Demo Workspace
              </span>
              <span>
                Isolated Sandbox Active — Sample data only. Real user accounts, seller files,
                Razorpay charges, and official certificates are disabled.
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await handleSignOut();
                setView('auth');
              }}
              className="px-3 py-1 rounded-md bg-white text-[#040B1E] font-semibold hover:bg-sky-50 transition-colors whitespace-nowrap shrink-0"
            >
              Exit Demo &amp; Sign In
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {view === 'landing' && (
          <LandingPage
            onStartBuying={(marketplace = 'all') => {
              if (marketplace === 'all') {
                setView('hub');
              } else {
                openMarketplace(marketplace, 'buy', 'all', null);
              }
            }}
            onStartSelling={() => setView('hub')}
            onOpenHome={() => setView('home')}
            onOpenAuth={() => setView('auth')}
            onOpenCertificates={() => {
              setVerifyHubTab('certificates');
              setView('verify-hub');
            }}
            onOpenReadiness={() => setView('readiness')}
          />
        )}

        {view === 'home' && (
          <HomePage
            onStartBuying={(marketplace = 'all', category = 'all') => {
              if (marketplace === 'all') {
                setView('hub');
              } else {
                openMarketplace(marketplace, 'buy', category, null);
              }
            }}
            onStartSelling={() => setView('hub')}
            onOpenListing={(listingId) => {
              void handleOpenListing(listingId);
            }}
            onOpenReadiness={() => setView('readiness')}
            onOpenAuth={() => setView('auth')}
            onStartDemo={handleStartDemo}
          />
        )}

        {view === 'auth' && (
          <AuthScreen
            onAuthenticated={(authedUser) => {
              setUser(authedUser);
              setView('hub');
            }}
            onExploreMarketplace={(type) => openMarketplace(type, 'buy', 'all', null)}
            onOpenReadiness={() => setView('readiness')}
          />
        )}

        {view === 'hub' && (
          <ServiceHub
            user={user}
            onOpenSoftware={(mode) => openMarketplace('software', mode, 'all', null)}
            onOpenAiModels={(mode) => openMarketplace('ai_model', mode, 'all', null)}
            onOpenData={(mode) => openMarketplace('data', mode, 'all', null)}
            onOpenVerifyHub={(tab = 'reports') => {
              setVerifyHubTab(tab);
              setView('verify-hub');
            }}
            onOpenReadiness={() => setView('readiness')}
            onOpenAuth={() => setView('auth')}
          />
        )}

        {view === 'software' && (
          <MarketplaceServiceWorkspace
            key="software"
            marketplaceType="software"
            user={user}
            initialMode={workspaceMode}
            initialCategory={marketplaceCategory}
            initialSelectedListingId={selectedListingId}
            onBackToHub={() => setView('hub')}
            onRequireAuth={() => setView('auth')}
            onOpenReadiness={() => setView('readiness')}
            onOpenCertificates={() => {
              setVerifyHubTab('certificates');
              setView('verify-hub');
            }}
          />
        )}

        {view === 'ai-model' && (
          <MarketplaceServiceWorkspace
            key="ai_model"
            marketplaceType="ai_model"
            user={user}
            initialMode={workspaceMode}
            initialCategory={marketplaceCategory}
            initialSelectedListingId={selectedListingId}
            onBackToHub={() => setView('hub')}
            onRequireAuth={() => setView('auth')}
            onOpenReadiness={() => setView('readiness')}
            onOpenCertificates={() => {
              setVerifyHubTab('certificates');
              setView('verify-hub');
            }}
          />
        )}

        {view === 'data' && (
          <MarketplaceServiceWorkspace
            key="data"
            marketplaceType="data"
            user={user}
            initialMode={workspaceMode}
            initialCategory={marketplaceCategory}
            initialSelectedListingId={selectedListingId}
            onBackToHub={() => setView('hub')}
            onRequireAuth={() => setView('auth')}
            onOpenReadiness={() => setView('readiness')}
            onOpenCertificates={() => {
              setVerifyHubTab('certificates');
              setView('verify-hub');
            }}
          />
        )}

        {view === 'verify-hub' && (
          <VerificationCertificatesHub
            user={user}
            initialTab={verifyHubTab}
            onBackToHub={() => setView('hub')}
            onRequireAuth={() => setView('auth')}
            onOpenReadiness={() => setView('readiness')}
          />
        )}

        {view === 'readiness' && <SystemReadinessView />}
      </main>
    </div>
  );
}
