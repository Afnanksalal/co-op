'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PaperPlaneTilt, Stop, TerminalWindow, X } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  cancelChat,
  isTauriRuntime,
  runAgentChat,
  type DesktopState,
} from '@/lib/desktop/runtime';
import { MarkdownOutput } from './markdown';
import type { View } from './shell-types';
import { errorMessage, titleForView } from './utils';

const ADVISORS = [
  { id: 'operations', label: 'Operations' },
  { id: 'finance', label: 'Finance' },
  { id: 'sales', label: 'Sales' },
  { id: 'legal', label: 'Legal' },
  { id: 'competitor', label: 'Competitor' },
];

export function CopilotDrawer({
  open,
  activeView,
  state,
  seed,
  onClose,
  onStateUpdated,
  onOpenOps,
}: {
  open: boolean;
  activeView: View;
  state: DesktopState | null;
  seed?: { agentType?: string; prompt?: string } | null;
  onClose: () => void;
  onStateUpdated: (next: DesktopState) => void;
  onOpenOps: () => void;
}) {
  const [agentType, setAgentType] = useState('operations');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [streamed, setStreamed] = useState('');
  const [answer, setAnswer] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (seed?.agentType) setAgentType(seed.agentType);
    if (seed?.prompt) setPrompt(seed.prompt);
  }, [seed]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;
    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<{ sessionId: string; delta: string }>('chat-token', (event) => {
          if (active) setStreamed((prev) => prev + event.payload.delta);
        })
      )
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unlisten?.();
    };
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setErr('');
    setStreamed('');
    setAnswer('');
    try {
      const next = await runAgentChat({
        message: `[Context: ${titleForView(activeView)}] ${prompt.trim()}`,
        agentType,
        a2aEnabled: false,
        ragEnabled: true,
        researchEnabled: false,
        councilMode: 'off',
      });
      onStateUpdated(next);
      const latest = next.chatSessions[0]?.messages.at(-1)?.content ?? '';
      setAnswer(latest);
      setPrompt('');
    } catch (error) {
      setErr(errorMessage(error, 'Copilot request failed'));
    } finally {
      setBusy(false);
    }
  }

  const displayed = busy ? streamed : answer;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex justify-end">
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/35 backdrop-blur-[1px]"
            aria-label="Close Copilot"
            onClick={onClose}
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-background shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <TerminalWindow className="h-4 w-4" />
                <span className="font-serif text-base font-semibold">Contextual Copilot</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {titleForView(activeView)}
                </Badge>
              </div>
              <Button size="icon" variant="ghost" onClick={onClose} aria-label="Close Copilot">
                <X className="h-4 w-4" />
              </Button>
            </header>

            <div className="flex flex-wrap gap-1 border-b border-border/60 px-4 py-2">
              {ADVISORS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAgentType(item.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    agentType === item.id
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="coop-scrollbar flex-1 space-y-3 overflow-y-auto p-4">
              {!displayed && !err && (
                <div className="rounded-lg border border-dashed border-border p-4 text-xs leading-5 text-muted-foreground">
                  Ask anything grounded in{' '}
                  <strong className="text-foreground">
                    {state?.workspace.companyName || 'your company'}
                  </strong>
                  , your files, and Decision Traces. Ask to add a lead, record a decision, or set a
                  watchlist alert and Co-Op will stage it directly into{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOps();
                    }}
                    className="underline text-foreground"
                  >
                    Ops & Approvals
                  </button>
                  .
                </div>
              )}
              {err && (
                <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
                  {err}
                </div>
              )}
              {displayed && (
                <div className="rounded-lg border border-border bg-card p-4">
                  <MarkdownOutput text={displayed} compact />
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} className="border-t border-border p-3">
              <div className="flex gap-2">
                <input
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={`Ask ${agentType} advisor…`}
                  className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-foreground"
                />
                {busy ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="destructive"
                    aria-label="Stop"
                    onClick={() => void cancelChat()}
                  >
                    <Stop className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="submit" size="icon" disabled={!prompt.trim()} aria-label="Send">
                    <PaperPlaneTilt className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
