'use client';

import { useEffect, useState } from 'react';
import type { DesktopState, StartupProfile } from '@/lib/desktop/runtime';
import type { View } from '../shell-types';
import { DesktopPage, SegmentedControl } from '../shared';
import { CompanyOverview } from './company-overview';
import { RagPanel } from './files';
import { MemoryPanel } from './memory';
import { ResearchPanel } from './research';
import { WorkspacePanel } from './workspace';

type CompanyTab = 'files' | 'research' | 'memory' | 'profile' | 'overview';

const viewToTab: Partial<Record<View, CompanyTab>> = {
  workspace: 'files',
  rag: 'files',
  memory: 'memory',
  research: 'research',
};

const tabToView: Record<CompanyTab, View> = {
  overview: 'workspace',
  profile: 'workspace',
  files: 'rag',
  memory: 'memory',
  research: 'research',
};

export function CompanyPanel({
  state,
  activeView,
  profile,
  onProfileChange,
  busyAction,
  runWithState,
  refresh,
  setError,
  setMessage,
  setBusyAction,
  onNavigate,
  onSummonCopilot,
}: {
  state: DesktopState;
  activeView: View;
  profile: StartupProfile;
  onProfileChange: (profile: StartupProfile) => void;
  busyAction: string;
  runWithState: (
    label: string,
    action: () => Promise<DesktopState>,
    success: string
  ) => Promise<boolean>;
  refresh: () => Promise<void>;
  setError: (value: string) => void;
  setMessage: (value: string) => void;
  setBusyAction: (value: string) => void;
  onNavigate: (view: View) => void;
  onSummonCopilot?: (seed?: { agentType?: string; prompt?: string }) => void;
}) {
  const [localTab, setLocalTab] = useState<CompanyTab>('files');
  const routedTab = viewToTab[activeView] ?? 'files';
  const activeTab = activeView === 'workspace' ? localTab : routedTab;

  useEffect(() => {
    if (activeView !== 'workspace') {
      setLocalTab(routedTab);
    }
  }, [activeView, routedTab]);

  function openTab(tab: string) {
    const nextTab = tab as CompanyTab;
    setLocalTab(nextTab);
    onNavigate(tabToView[nextTab] ?? 'workspace');
  }

  return (
    <DesktopPage className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <SegmentedControl
          value={activeTab}
          onChange={openTab}
          options={[
            { id: 'files', label: 'Graph & Files' },
            { id: 'research', label: 'Research' },
            { id: 'memory', label: 'Memory' },
            { id: 'profile', label: 'Profile' },
            { id: 'overview', label: 'Overview' },
          ]}
        />
      </div>

      <div className="min-w-0">
        {activeTab === 'overview' && (
          <CompanyOverview
            state={state}
            profile={profile}
            onOpenProfile={() => openTab('profile')}
            onOpenFiles={() => openTab('files')}
            onOpenMemory={() => openTab('memory')}
            onOpenResearch={() => openTab('research')}
          />
        )}
        {activeTab === 'profile' && (
          <WorkspacePanel
            profile={profile}
            onProfileChange={onProfileChange}
            busyAction={busyAction}
            runWithState={runWithState}
          />
        )}
        {activeTab === 'files' && (
          <RagPanel
            state={state}
            busyAction={busyAction}
            runWithState={runWithState}
            onSummonCopilot={onSummonCopilot}
          />
        )}
        {activeTab === 'memory' && (
          <MemoryPanel state={state} busyAction={busyAction} runWithState={runWithState} />
        )}
        {activeTab === 'research' && (
          <ResearchPanel
            state={state}
            busyAction={busyAction}
            refresh={refresh}
            setError={setError}
            setMessage={setMessage}
            setBusyAction={setBusyAction}
            onNavigate={onNavigate}
          />
        )}
      </div>
    </DesktopPage>
  );
}
