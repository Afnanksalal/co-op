'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  acknowledgeLocalWarning,
  getActivationState,
  isTauriRuntime,
  triggerSchedulerTick,
  type DesktopState,
  type ModelSettings,
  type StartupProfile,
} from '@/lib/desktop/runtime';
import type { View } from './shell-types';
import { CommandPalette } from './command-palette';
import { CopilotDrawer } from './copilot-drawer';
import { DesktopHeader } from './desktop-header';
import { DesktopMobileNav, DesktopSidebar } from './desktop-sidebar';
import { Notice } from './shared';
import { ActivationPanel } from './panels/activation';
import { ChatPanel } from './panels/chat';
import { CompanyPanel } from './panels/company';
import { DashboardPanel, LoadingWorkbench, LockedPanel } from './panels/dashboard';
import { HistoryPanel } from './panels/history';
import { OnboardingPanel } from './panels/onboarding';
import { OperationsPanel } from './panels/operations';
import { OutreachPanel } from './panels/customers';
import { SettingsPanel } from './panels/settings';
import { ToolsPanel } from './panels/tools';
import { errorMessage, nextViewForState, onboardingRequired, successToastText } from './utils';

const COMPANY_VIEWS: View[] = ['workspace', 'rag', 'memory', 'research'];
const FIXED_WORKBENCH_VIEWS: View[] = [
  'chat',
  'ops',
  'history',
  'workspace',
  'rag',
  'memory',
  'research',
  'outreach',
  'tools',
  'settings',
];

export function LocalCoOpShell() {
  const [view, setView] = useState<View>('dashboard');
  const [state, setState] = useState<DesktopState | null>(null);
  const [settings, setSettings] = useState<ModelSettings | null>(null);
  const [workspace, setWorkspace] = useState<StartupProfile | null>(null);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [screenshotMode, setScreenshotMode] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotSeed, setCopilotSeed] = useState<{ agentType?: string; prompt?: string } | null>(
    null
  );
  const runtimeAvailable = isTauriRuntime();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((v) => !v);
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setCopilotOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function summonCopilot(seed?: { agentType?: string; prompt?: string }) {
    if (seed) setCopilotSeed({ ...seed });
    setCopilotOpen(true);
  }

  const lockedView =
    runtimeAvailable &&
    state !== null &&
    !state.isUsable &&
    view !== 'activation' &&
    view !== 'settings' &&
    view !== 'dashboard';
  const fixedWorkbench = !lockedView && FIXED_WORKBENCH_VIEWS.includes(view);
  const companyView = useMemo(() => COMPANY_VIEWS.includes(view), [view]);

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const shouldForceScreenshotTheme =
      new URLSearchParams(window.location.search).get('screenshot') === '1';
    setScreenshotMode(shouldForceScreenshotTheme);
    if (shouldForceScreenshotTheme) {
      document.documentElement.classList.add('dark');
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('coop-desktop-shell');
    return () => {
      document.documentElement.classList.remove('coop-desktop-shell');
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!runtimeAvailable) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<string>('index-warning', (event) => {
          toast.warning('Index Warning', { description: event.payload, duration: 6000 });
        })
      )
      .then((unlisten) => {
        if (cancelled) {
          unlisten();
        } else {
          cleanup = unlisten;
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [runtimeAvailable]);

  useEffect(() => {
    if (!state?.lastLocalWarning) return;
    toast.warning('Warning', {
      description: state.lastLocalWarning,
      duration: 8000,
      id: 'local-warning',
    });
    void acknowledgeLocalWarning()
      .then((next) => setState(next))
      .catch(() => undefined);
  }, [state?.lastLocalWarning]);

  function setMessage(value: string) {
    const text = successToastText(value);
    if (!text) {
      toast.dismiss('desktop-success');
      return;
    }
    toast.success(text, {
      id: 'desktop-success',
      duration: 1800,
    });
  }

  async function refresh() {
    setError('');
    try {
      const next = await getActivationState();
      setState(next);
      setSettings(next.modelSettings);
      setWorkspace(next.workspace);
      const redirect = nextViewForState(next, view, runtimeAvailable);
      if (redirect) setView(redirect);
    } catch (error) {
      setError(errorMessage(error, 'Failed to load Co-Op Desktop'));
    }
  }

  async function runWithState(
    label: string,
    action: () => Promise<DesktopState>,
    success: string
  ): Promise<boolean> {
    setBusyAction(label);
    setError('');
    setMessage('');
    try {
      const next = await action();
      setState(next);
      setSettings(next.modelSettings);
      setWorkspace(next.workspace);
      setMessage(success);
      const redirect = nextViewForState(next, view, runtimeAvailable);
      if (redirect) setView(redirect);
      return true;
    } catch (error) {
      setError(errorMessage(error, 'Action failed'));
      return false;
    } finally {
      setBusyAction('');
    }
  }

  function openView(nextView: View) {
    const guardedView =
      state?.isUsable &&
      onboardingRequired(state.workspace) &&
      !['activation', 'settings', 'onboarding'].includes(nextView)
        ? 'onboarding'
        : nextView;
    setView(guardedView);
    setMobileMenuOpen(false);
  }

  return (
    <main className="h-dvh overflow-hidden bg-background text-foreground">
      <DesktopMobileNav
        open={mobileMenuOpen}
        activeView={view}
        state={state}
        screenshotMode={screenshotMode}
        onClose={() => setMobileMenuOpen(false)}
        onOpenView={openView}
      />

      <DesktopSidebar
        activeView={view}
        state={state}
        collapsed={sidebarCollapsed}
        screenshotMode={screenshotMode}
        onToggleCollapsed={() => setSidebarCollapsed((value) => !value)}
        onOpenView={openView}
      />

      <section
        className={`flex h-dvh min-w-0 flex-col overflow-hidden pt-14 transition-[padding] duration-300 md:pt-0 ${sidebarCollapsed ? 'md:pl-[72px]' : 'md:pl-[260px]'}`}
      >
        <DesktopHeader
          view={view}
          state={state}
          busyAction={busyAction}
          onRefresh={() => void refresh()}
          onOpenMobileNav={() => setMobileMenuOpen(true)}
          onOpenView={openView}
          onOpenCommand={() => setCommandOpen(true)}
          onOpenCopilot={() => summonCopilot()}
        />

        <motion.div
          key={view}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className={`mx-auto flex min-h-0 w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 md:px-8 md:py-7 ${
            fixedWorkbench
              ? 'flex-col gap-4 overflow-hidden'
              : 'coop-page-scroll coop-scrollbar flex-col gap-5'
          }`}
        >
          {state && !runtimeAvailable && !screenshotMode && (
            <Notice
              tone="warning"
              text="This preview can show the interface. Install or run Co-Op Desktop to use local business tools."
            />
          )}
          {error && <Notice tone="error" text={error} />}

          {lockedView && <LockedPanel onActivate={() => openView('activation')} />}
          {!lockedView && view === 'onboarding' && state && workspace && (
            <OnboardingPanel
              profile={workspace}
              onProfileChange={setWorkspace}
              busyAction={busyAction}
              runWithState={runWithState}
              onComplete={() => openView('dashboard')}
            />
          )}
          {!lockedView && view === 'dashboard' && state && (
            <DashboardPanel
              state={state}
              onNavigate={openView}
              onSummonCopilot={summonCopilot}
            />
          )}
          {!lockedView && view === 'activation' && (
            <ActivationPanel state={state} busyAction={busyAction} runWithState={runWithState} />
          )}
          {!lockedView && companyView && state && workspace && (
            <CompanyPanel
              state={state}
              activeView={view}
              profile={workspace}
              onProfileChange={setWorkspace}
              busyAction={busyAction}
              runWithState={runWithState}
              refresh={refresh}
              setError={setError}
              setMessage={setMessage}
              setBusyAction={setBusyAction}
              onNavigate={openView}
            />
          )}
          {!lockedView && view === 'chat' && state && (
            <ChatPanel state={state} busyAction={busyAction} runWithState={runWithState} />
          )}
          {!lockedView && view === 'ops' && state && (
            <OperationsPanel
              refreshWorkspace={refresh}
              setError={setError}
              setMessage={setMessage}
            />
          )}
          {!lockedView && view === 'outreach' && state && (
            <OutreachPanel state={state} busyAction={busyAction} runWithState={runWithState} />
          )}
          {!lockedView && view === 'tools' && state && (
            <ToolsPanel
              state={state}
              busyAction={busyAction}
              runWithState={runWithState}
              setError={setError}
              setMessage={setMessage}
              setBusyAction={setBusyAction}
            />
          )}
          {!lockedView && view === 'settings' && settings && (
            <SettingsPanel
              settings={settings}
              setSettings={setSettings}
              busyAction={busyAction}
              runWithState={runWithState}
            />
          )}
          {!lockedView && view === 'history' && state && (
            <HistoryPanel
              state={state}
              setError={setError}
              setMessage={setMessage}
              setBusyAction={setBusyAction}
              busyAction={busyAction}
              refresh={refresh}
            />
          )}
          {!state && <LoadingWorkbench />}
        </motion.div>
      </section>

      <CommandPalette
        open={commandOpen}
        state={state}
        onClose={() => setCommandOpen(false)}
        onNavigate={openView}
        onOpenCopilot={summonCopilot}
        onTriggerHeartbeat={() => {
          void triggerSchedulerTick()
            .then((ran) => {
              setMessage(ran > 0 ? `Executed ${ran} due scheduled job(s).` : 'No jobs due right now.');
              return refresh();
            })
            .catch((e) => setError(errorMessage(e, 'Heartbeat tick failed')));
        }}
      />

      <CopilotDrawer
        open={copilotOpen}
        activeView={view}
        state={state}
        seed={copilotSeed}
        onClose={() => setCopilotOpen(false)}
        onStateUpdated={(next) => {
          setState(next);
          setSettings(next.modelSettings);
          setWorkspace(next.workspace);
        }}
        onOpenOps={() => openView('ops')}
      />
    </main>
  );
}
