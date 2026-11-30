import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import { Loader2, MailCheck } from 'lucide-react';
import { auth, testConnection } from './lib/firebase';
import { ensureUserProfile, updateUserPreferences } from './lib/firestoreService';
import { getTodayIsoDate } from './lib/translations';
import { useBusinessData } from './hooks/useBusinessData';
import { useVoiceAssistant } from './hooks/useVoiceAssistant';
import type { Language, PageRoute, UserProfile } from './types/business';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/ToastProvider';
import { OfflineIndicator } from './components/PWAInstallButton';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { MainDashboardPage } from './pages/MainDashboardPage';
import { VoiceWorkspacePage } from './pages/VoiceWorkspacePage';
import { SalesPage } from './pages/SalesPage';
import { CustomersPage } from './pages/CustomersPage';
import { InventoryPage } from './pages/InventoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { RemindersPage } from './pages/RemindersPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { SettingsPage } from './pages/SettingsPage';

function AppShell() {
  const { showToast } = useToast();
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [route, setRoute] = useState<PageRoute>('landing');
  const [creatingBusiness, setCreatingBusiness] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [language, setLanguage] = useState<Language>('en');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const notifiedRemindersRef = useRef<Set<string>>(new Set());

  // Startup Firestore connectivity verification
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user && user.emailVerified) {
        try {
          const prof = await ensureUserProfile({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'Business Owner',
          });
          setProfile(prof);
          setLanguage(prof.preferredLanguage || 'en');
          setVoiceEnabled(prof.voiceResponseEnabled !== false);
          setRoute((prev) => (prev === 'landing' || prev === 'auth' ? 'dashboard' : prev));
        } catch (err) {
          console.error('Profile initialization error:', err);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const verifiedUid =
    firebaseUser && firebaseUser.emailVerified ? firebaseUser.uid : null;

  const activeBusinessId = profile?.activeBusinessId || '';

  const {
    businesses,
    activeBusiness,
    businessesLoaded,
    dataLoading,
    sales,
    customers,
    creditTransactions,
    products,
    inventoryTransactions,
    reminders,
    conversationLogs,
    metrics,
  } = useBusinessData(verifiedUid, activeBusinessId);

  // Sync activeBusinessId if user has businesses but profile.activeBusinessId is empty or stale
  useEffect(() => {
    if (verifiedUid && businessesLoaded && businesses.length > 0) {
      const exists = businesses.some((b) => b.id === activeBusinessId);
      if (!exists) {
        const firstId = businesses[0].id;
        setProfile((prev) => (prev ? { ...prev, activeBusinessId: firstId } : prev));
        void updateUserPreferences(verifiedUid, { activeBusinessId: firstId });
      }
    }
  }, [verifiedUid, businessesLoaded, businesses, activeBusinessId]);

  const snapshotContext = useMemo(
    () => ({
      todaySales: metrics.todaySales,
      yesterdaySales: metrics.yesterdaySales,
      weeklySales: metrics.weeklySales,
      monthlySales: metrics.monthlySales,
      totalCreditOutstanding: metrics.totalCustomerCredit,
      totalInventoryItems: metrics.totalInventoryItems,
      totalInventoryUnits: metrics.totalInventoryUnits,
      lowStockProducts: metrics.lowStockProducts.map((p) => ({
        name: p.name,
        quantity: p.quantity,
        unit: p.unit,
        minStockLevel: p.minStockLevel,
      })),
      bestSellingProducts: metrics.bestSellingProducts,
    }),
    [metrics]
  );

  const voice = useVoiceAssistant({
    business: activeBusiness,
    language,
    voiceEnabled,
    sales,
    customers,
    products,
    reminders,
    snapshotContext,
  });

  // Foreground reminder alert checker
  useEffect(() => {
    if (!activeBusiness || reminders.length === 0) return;
    const checkDue = () => {
      const today = getTodayIsoDate();
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      for (const r of reminders) {
        if (r.status !== 'pending') continue;
        if (r.dueDate === today && (!r.dueTime || r.dueTime <= hhmm)) {
          if (!notifiedRemindersRef.current.has(r.id)) {
            notifiedRemindersRef.current.add(r.id);
            showToast(`Reminder: ${r.title}`, 'info');
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('VOICE AGENT Reminder', { body: r.title });
            }
          }
        }
      }
    };
    checkDue();
    const timer = setInterval(checkDue, 60000);
    return () => clearInterval(timer);
  }, [activeBusiness, reminders, showToast]);

  const handleChangeLanguage = async (lang: Language) => {
    setLanguage(lang);
    if (verifiedUid) {
      setProfile((prev) => (prev ? { ...prev, preferredLanguage: lang } : prev));
      try {
        await updateUserPreferences(verifiedUid, { preferredLanguage: lang });
      } catch {
        // Non-fatal UI sync
      }
    }
  };

  const handleToggleVoice = async () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (!next) {
      voice.stopSpeaking();
    }
    if (verifiedUid) {
      setProfile((prev) => (prev ? { ...prev, voiceResponseEnabled: next } : prev));
      try {
        await updateUserPreferences(verifiedUid, { voiceResponseEnabled: next });
      } catch {
        // Non-fatal UI sync
      }
    }
  };

  const handleSwitchBusiness = async (bizId: string) => {
    if (!verifiedUid) return;
    setProfile((prev) => (prev ? { ...prev, activeBusinessId: bizId } : prev));
    await updateUserPreferences(verifiedUid, { activeBusinessId: bizId });
    showToast('Switched active business workspace.', 'success');
    setRoute('dashboard');
  };

  const handleSignOut = async () => {
    voice.stopSpeaking();
    await signOut(auth);
    setProfile(null);
    setCreatingBusiness(false);
    setRoute('landing');
    showToast('Signed out.', 'info');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F2] flex flex-col items-center justify-center gap-3 text-[#292B27]">
        <Loader2 className="w-7 h-7 animate-spin text-[#315C46]" />
        <p className="text-sm font-medium text-[#5C5F58]">Loading VOICE AGENT...</p>
      </div>
    );
  }

  // Unauthenticated views
  if (!firebaseUser) {
    if (route === 'auth') {
      return (
        <AuthPage
          mode="auth"
          onBackToLanding={() => setRoute('landing')}
          onBusinessCreated={() => setRoute('dashboard')}
        />
      );
    }
    return (
      <LandingPage
        onGetStarted={() => setRoute('auth')}
        onSignIn={() => setRoute('auth')}
      />
    );
  }

  // Email verification gate if email/password account is unverified
  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#FAF8F2] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#EAE5DA] rounded-2xl p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#E6EFE6] text-[#315C46] flex items-center justify-center mx-auto">
            <MailCheck className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#292B27]">
            Verify Your Email Address
          </h2>
          <p className="text-sm text-[#5C5F58] leading-relaxed">
            A verification link is required for <strong>{firebaseUser.email}</strong> before accessing Firestore ledgers.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={async () => {
                await sendEmailVerification(firebaseUser);
                showToast('Verification email sent.', 'success');
              }}
              className="w-full py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] cursor-pointer"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={async () => {
                await firebaseUser.reload();
                if (auth.currentUser?.emailVerified) {
                  window.location.reload();
                } else {
                  showToast('Email is not verified yet.', 'info');
                }
              }}
              className="w-full py-2.5 rounded-xl border border-[#EAE5DA] text-sm font-medium text-[#292B27] hover:bg-[#FAF8F2] cursor-pointer"
            >
              I Verified My Email — Refresh
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs text-[#6F726B] hover:underline pt-1 cursor-pointer"
            >
              Sign out &amp; use Google Sign-In instead
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Wait for businesses check before onboarding or dashboard
  if (!businessesLoaded) {
    return (
      <div className="min-h-screen bg-[#FAF8F2] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#315C46]" />
        <p className="text-sm font-medium text-[#5C5F58]">Loading your business ledger...</p>
      </div>
    );
  }

  // Business account registration / creation screen
  if (businesses.length === 0 || creatingBusiness || !activeBusiness) {
    return (
      <AuthPage
        mode="register-business"
        userEmail={firebaseUser.email || ''}
        userName={firebaseUser.displayName || ''}
        onBackToLanding={() => {
          if (businesses.length > 0) {
            setCreatingBusiness(false);
          } else {
            void handleSignOut();
          }
        }}
        onBusinessCreated={() => {
          setCreatingBusiness(false);
          setRoute('dashboard');
        }}
      />
    );
  }

  const effectiveRoute: PageRoute =
    route === 'landing' || route === 'auth' ? 'dashboard' : route;

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#292B27] flex">
      <Sidebar
        currentRoute={effectiveRoute}
        onNavigate={setRoute}
        business={activeBusiness}
        profile={profile}
        pendingReminderCount={metrics.pendingReminders.length}
        lowStockCount={metrics.lowStockProducts.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          currentRoute={effectiveRoute}
          businessName={activeBusiness.name}
          language={language}
          onChangeLanguage={handleChangeLanguage}
          voiceEnabled={voiceEnabled}
          onToggleVoice={handleToggleVoice}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {effectiveRoute === 'dashboard' && (
            <MainDashboardPage
              dataLoading={dataLoading}
              metrics={metrics}
              sales={sales}
              creditTransactions={creditTransactions}
              inventoryTransactions={inventoryTransactions}
              products={products}
              onNavigate={setRoute}
              voiceState={voice.voiceState}
              connectionState={voice.connectionState}
              statusMessage={voice.statusMessage}
              micAvailable={voice.micAvailable}
              isMuted={voice.isMuted}
              voiceName={voice.voiceName}
              volume={voice.volume}
              onChangeVolume={voice.setVolume}
              onToggleMute={voice.toggleMute}
              onRetryConnection={() => void voice.retryConnection()}
              language={language}
              onChangeLanguage={handleChangeLanguage}
              voiceEnabled={voiceEnabled}
              onToggleVoice={handleToggleVoice}
              isSpeechSupported={voice.isSpeechSupported}
              isSpeaking={voice.isSpeaking}
              interimTranscript={voice.interimTranscript}
              audioLevels={voice.audioLevels}
              assistantReply={voice.assistantReply}
              errorMessage={voice.errorMessage}
              pendingConfirmation={voice.pendingConfirmation}
              pendingReminderDraft={voice.pendingReminderDraft}
              conversationLogs={conversationLogs}
              onStartListening={() => void voice.startListening()}
              onStopListening={voice.stopListening}
              onSubmitText={(t) => void voice.processManualCommand(t)}
              onConfirm={() => void voice.confirmPendingAction()}
              onCancel={() => void voice.cancelPendingAction()}
              onSubmitReminderTime={(t) => void voice.submitReminderWithTime(t)}
              onClearConversation={() => void voice.clearConversation()}
            />
          )}

          {effectiveRoute === 'voice-workspace' && (
            <VoiceWorkspacePage
              voiceState={voice.voiceState}
              connectionState={voice.connectionState}
              statusMessage={voice.statusMessage}
              micAvailable={voice.micAvailable}
              isMuted={voice.isMuted}
              voiceName={voice.voiceName}
              volume={voice.volume}
              onChangeVolume={voice.setVolume}
              onToggleMute={voice.toggleMute}
              onRetryConnection={() => void voice.retryConnection()}
              language={language}
              onChangeLanguage={handleChangeLanguage}
              voiceEnabled={voiceEnabled}
              onToggleVoice={handleToggleVoice}
              isSpeechSupported={voice.isSpeechSupported}
              isSpeaking={voice.isSpeaking}
              interimTranscript={voice.interimTranscript}
              audioLevels={voice.audioLevels}
              assistantReply={voice.assistantReply}
              errorMessage={voice.errorMessage}
              pendingConfirmation={voice.pendingConfirmation}
              pendingReminderDraft={voice.pendingReminderDraft}
              conversationLogs={conversationLogs}
              onStartListening={() => void voice.startListening()}
              onStopListening={voice.stopListening}
              onSubmitText={(t) => void voice.processManualCommand(t)}
              onConfirm={() => void voice.confirmPendingAction()}
              onCancel={() => void voice.cancelPendingAction()}
              onSubmitReminderTime={(t) => void voice.submitReminderWithTime(t)}
              onClearConversation={() => void voice.clearConversation()}
            />
          )}

          {effectiveRoute === 'sales' && (
            <SalesPage business={activeBusiness} sales={sales} products={products} />
          )}

          {effectiveRoute === 'customers' && (
            <CustomersPage
              business={activeBusiness}
              customers={customers}
              creditTransactions={creditTransactions}
            />
          )}

          {effectiveRoute === 'inventory' && (
            <InventoryPage
              business={activeBusiness}
              products={products}
              inventoryTransactions={inventoryTransactions}
            />
          )}

          {effectiveRoute === 'reports' && (
            <ReportsPage
              language={language}
              metrics={metrics}
              customers={customers}
              onSpeakReport={(text, lang) => void voice.speak(text, lang, true)}
            />
          )}

          {effectiveRoute === 'reminders' && (
            <RemindersPage business={activeBusiness} reminders={reminders} />
          )}

          {effectiveRoute === 'transactions' && (
            <TransactionsPage
              sales={sales}
              creditTransactions={creditTransactions}
              inventoryTransactions={inventoryTransactions}
            />
          )}

          {effectiveRoute === 'settings' && profile && (
            <SettingsPage
              profile={profile}
              business={activeBusiness}
              businesses={businesses}
              language={language}
              voiceEnabled={voiceEnabled}
              voiceName={voice.voiceName}
              volume={voice.volume}
              onChangeVoiceName={voice.setVoiceName}
              onChangeVolume={voice.setVolume}
              onChangeLanguage={handleChangeLanguage}
              onToggleVoice={handleToggleVoice}
              onTestVoice={(text, lang, force) => void voice.speak(text, lang, force)}
              onSwitchBusiness={handleSwitchBusiness}
              onOpenCreateBusiness={() => setCreatingBusiness(true)}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppShell />
        <OfflineIndicator />
      </ToastProvider>
    </ErrorBoundary>
  );
}
