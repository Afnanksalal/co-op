'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Calculator,
  ChatsCircle,
  CheckSquareOffset,
  FileText,
  House,
  MagnifyingGlass,
  Play,
  Plugs,
  UsersThree,
} from '@phosphor-icons/react';
import type { DesktopState } from '@/lib/desktop/runtime';
import type { DesktopIcon, View } from './shell-types';

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: DesktopIcon;
  run: () => void;
}

export function CommandPalette({
  open,
  state,
  onClose,
  onNavigate,
  onOpenCopilot,
  onTriggerHeartbeat,
}: {
  open: boolean;
  state: DesktopState | null;
  onClose: () => void;
  onNavigate: (view: View) => void;
  onOpenCopilot: (seed?: { agentType?: string; prompt?: string }) => void;
  onTriggerHeartbeat: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const nav: CommandItem[] = [
      { id: 'nav-dashboard', group: 'Navigate', label: 'Today · Mission Control', hint: 'Home', icon: House, run: () => onNavigate('dashboard') },
      { id: 'nav-ops', group: 'Navigate', label: 'Ops & Approvals Queue', hint: 'Triage', icon: CheckSquareOffset, run: () => onNavigate('ops') },
      { id: 'nav-rag', group: 'Navigate', label: 'Spatial Knowledge Graph & Files', hint: 'Brain', icon: FileText, run: () => onNavigate('rag') },
      { id: 'nav-outreach', group: 'Navigate', label: 'Customers & Pipeline Funnel', hint: 'CRM', icon: UsersThree, run: () => onNavigate('outreach') },
      { id: 'nav-tools', group: 'Navigate', label: 'Money · Runway, Cap Table & Pitch', hint: 'Finance', icon: Calculator, run: () => onNavigate('tools') },
      { id: 'nav-workspace', group: 'Navigate', label: 'Company Profile & Research', hint: 'Workspace', icon: Briefcase, run: () => onNavigate('workspace') },
      { id: 'nav-settings', group: 'Navigate', label: 'Settings · Models & Providers', hint: 'Config', icon: Plugs, run: () => onNavigate('settings') },
    ];

    const actions: CommandItem[] = [
      { id: 'act-copilot', group: 'Agent Actions', label: 'Summon Contextual Copilot', hint: '⌘J', icon: ChatsCircle, run: () => onOpenCopilot() },
      { id: 'act-ops', group: 'Agent Actions', label: 'Ask Operations Advisor', hint: 'Agent', icon: ChatsCircle, run: () => onOpenCopilot({ agentType: 'operations', prompt: 'Review our highest-leverage operational bottleneck this week.' }) },
      { id: 'act-fin', group: 'Agent Actions', label: 'Ask Finance Advisor about runway', hint: 'Agent', icon: Calculator, run: () => onOpenCopilot({ agentType: 'finance', prompt: 'Stress-test our runway and burn assumptions.' }) },
      { id: 'act-sales', group: 'Agent Actions', label: 'Ask Sales Advisor to stage prospects', hint: 'Agent', icon: UsersThree, run: () => onOpenCopilot({ agentType: 'sales', prompt: 'Suggest 3 concrete outbound angles for our ICP.' }) },
      { id: 'act-tick', group: 'Agent Actions', label: 'Run due background heartbeats now', hint: 'Scheduler', icon: Play, run: onTriggerHeartbeat },
    ];

    const entities: CommandItem[] = [];
    for (const doc of (state?.documents ?? []).slice(0, 6)) {
      entities.push({
        id: `doc-${doc.id}`,
        group: 'Company Files',
        label: doc.title,
        hint: 'File',
        icon: FileText,
        run: () => onOpenCopilot({ prompt: `Summarize key facts and risks from our file "${doc.title}".` }),
      });
    }
    for (const lead of (state?.leads ?? []).slice(0, 6)) {
      entities.push({
        id: `lead-${lead.id}`,
        group: 'Prospects',
        label: lead.name || lead.companyName || 'Prospect',
        hint: lead.email || 'No email',
        icon: UsersThree,
        run: () => onNavigate('outreach'),
      });
    }
    return [...actions, ...nav, ...entities];
  }, [state, onNavigate, onOpenCopilot, onTriggerHeartbeat]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items
      .filter((item) => `${item.label} ${item.group} ${item.hint ?? ''}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [items, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center bg-black/50 px-4 pt-[14vh] backdrop-blur-[2px]">
      <button type="button" className="absolute inset-0" aria-label="Close command palette" onClick={onClose} />
      <div
        role="dialog"
        aria-label="Command palette"
        className="relative z-10 w-full max-w-xl overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelected((i) => Math.min(filtered.length - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelected((i) => Math.max(0, i - 1));
          } else if (e.key === 'Enter' && filtered[selected]) {
            e.preventDefault();
            const target = filtered[selected];
            onClose();
            target.run();
          }
        }}
      >
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <MagnifyingGlass className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to view, search files/prospects, or invoke an agent…"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              No matching commands or records.
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selected;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelected(idx)}
                  onClick={() => {
                    onClose();
                    item.run();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/50'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate font-medium text-foreground">{item.label}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {item.hint && (
                      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                        {item.hint}
                      </span>
                    )}
                    <ArrowRight className={`h-3.5 w-3.5 ${active ? 'opacity-100' : 'opacity-0'}`} />
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
