'use client';

import { useMemo, useRef, useState } from 'react';
import {
  ArrowsOutSimple,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  TerminalWindow,
} from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { KnowledgeGraphNode, KnowledgeGraphSnapshot } from '@/lib/desktop/runtime';

const KIND_STYLE: Record<string, { dot: string; label: string }> = {
  company: { dot: '#18181b', label: 'Company' },
  document: { dot: '#2563eb', label: 'File' },
  memory: { dot: '#059669', label: 'Decision' },
  lead: { dot: '#d97706', label: 'Prospect' },
  workflow: { dot: '#7c3aed', label: 'Plan' },
  campaign: { dot: '#db2777', label: 'Campaign' },
  alert: { dot: '#dc2626', label: 'Monitor' },
};

function kindMeta(kind: string) {
  return KIND_STYLE[kind.toLowerCase()] ?? { dot: '#64748b', label: kind };
}

const CARD_W = 168;
const CARD_H = 54;

function computeInitialPositions(nodes: KnowledgeGraphNode[]) {
  const map = new Map<string, { x: number; y: number }>();
  const company = nodes.find((n) => n.nodeType === 'company') ?? nodes[0];
  if (company) {
    map.set(company.id, { x: 350, y: 180 });
  }

  const leftKinds = new Set(['document', 'memory']);
  const rightKinds = new Set(['lead', 'campaign', 'alert', 'workflow']);
  const leftNodes = nodes.filter((n) => n.id !== company?.id && leftKinds.has(n.nodeType));
  const rightNodes = nodes.filter((n) => n.id !== company?.id && rightKinds.has(n.nodeType));
  const otherNodes = nodes.filter(
    (n) => n.id !== company?.id && !leftKinds.has(n.nodeType) && !rightKinds.has(n.nodeType)
  );

  const placeColumn = (list: KnowledgeGraphNode[], colX: number, startY: number, gapY: number) => {
    const totalH = (list.length - 1) * gapY;
    const offsetY = startY - totalH / 2;
    list.forEach((node, idx) => {
      map.set(node.id, { x: colX, y: Math.max(24, offsetY + idx * gapY) });
    });
  };

  placeColumn(leftNodes, 40, 180, 74);
  placeColumn([...rightNodes, ...otherNodes], 660, 180, 74);
  return map;
}

export function KnowledgeCanvas({
  graph,
  onAskAboutNode,
}: {
  graph: KnowledgeGraphSnapshot | null;
  onAskAboutNode?: (node: KnowledgeGraphNode) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [zoom, setZoom] = useState(0.92);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [overrides, setOverrides] = useState<Record<string, { x: number; y: number }>>({});
  const dragRef = useRef<{
    mode: 'pan' | 'node';
    nodeId?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const nodes = graph?.nodes ?? [];
  const edges = graph?.edges ?? [];

  const kinds = useMemo(() => {
    const set = new Set<string>();
    for (const n of nodes) set.add(n.nodeType);
    return ['all', ...Array.from(set)];
  }, [nodes]);

  const visibleNodes = useMemo(() => {
    const filtered =
      kindFilter === 'all'
        ? nodes
        : nodes.filter((n) => n.nodeType === kindFilter || n.nodeType === 'company');
    return filtered.slice(0, 32);
  }, [nodes, kindFilter]);

  const basePositions = useMemo(() => computeInitialPositions(visibleNodes), [visibleNodes]);

  const getPos = (id: string) => overrides[id] ?? basePositions.get(id) ?? { x: 350, y: 180 };

  const visibleIdSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => edges.filter((e) => visibleIdSet.has(e.source) && visibleIdSet.has(e.target)).slice(0, 60),
    [edges, visibleIdSet]
  );

  const selectedNode = visibleNodes.find((n) => n.id === selectedId) ?? visibleNodes[0] ?? null;

  const connectedIds = useMemo(() => {
    if (!selectedNode) return new Set<string>();
    const set = new Set<string>([selectedNode.id]);
    for (const e of visibleEdges) {
      if (e.source === selectedNode.id) set.add(e.target);
      if (e.target === selectedNode.id) set.add(e.source);
    }
    return set;
  }, [selectedNode, visibleEdges]);

  const selectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return visibleEdges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
  }, [selectedNode, visibleEdges]);

  if (nodes.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
        Add files, decisions, or prospects to populate your spatial canvas.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Minimal Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                kindFilter === k
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {k === 'all' ? 'All' : kindMeta(k).label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.12).toFixed(2))))}
          >
            <MagnifyingGlassMinus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-10 text-center font-mono text-[11px] text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.12).toFixed(2))))}
          >
            <MagnifyingGlassPlus className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            aria-label="Reset view"
            onClick={() => {
              setZoom(0.92);
              setPan({ x: 0, y: 0 });
              setOverrides({});
            }}
          >
            <ArrowsOutSimple className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Notion / Obsidian-Style Spatial Card Canvas + Side Peek */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_270px]">
        <div
          className="relative h-[430px] w-full cursor-grab overflow-hidden rounded-xl border border-border/70 bg-muted/20 active:cursor-grabbing"
          style={{
            backgroundImage:
              'radial-gradient(hsl(var(--muted-foreground) / 0.24) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('[data-node-card]')) return;
            dragRef.current = {
              mode: 'pan',
              startX: e.clientX,
              startY: e.clientY,
              origX: pan.x,
              origY: pan.y,
            };
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current;
            if (!drag) return;
            const dx = e.clientX - drag.startX;
            const dy = e.clientY - drag.startY;
            if (drag.mode === 'pan') {
              setPan({ x: drag.origX + dx, y: drag.origY + dy });
            } else if (drag.mode === 'node' && drag.nodeId) {
              setOverrides((prev) => ({
                ...prev,
                [drag.nodeId!]: {
                  x: drag.origX + dx / zoom,
                  y: drag.origY + dy / zoom,
                },
              }));
            }
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerLeave={() => {
            dragRef.current = null;
          }}
        >
          <div
            className="absolute inset-0 origin-top-left"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            {/* Curved Bezier Connectors */}
            <svg className="pointer-events-none absolute inset-0 h-[900px] w-[1200px] overflow-visible">
              {visibleEdges.map((edge, idx) => {
                const s = getPos(edge.source);
                const t = getPos(edge.target);
                const sCenterX = s.x + CARD_W / 2;
                const sCenterY = s.y + CARD_H / 2;
                const tCenterX = t.x + CARD_W / 2;
                const tCenterY = t.y + CARD_H / 2;

                const fromRight = tCenterX >= sCenterX;
                const x1 = fromRight ? s.x + CARD_W : s.x;
                const y1 = sCenterY;
                const x2 = fromRight ? t.x : t.x + CARD_W;
                const y2 = tCenterY;
                const curve = Math.max(44, Math.abs(x2 - x1) * 0.45);
                const cx1 = fromRight ? x1 + curve : x1 - curve;
                const cx2 = fromRight ? x2 - curve : x2 + curve;
                const d = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;

                const active =
                  selectedNode &&
                  (edge.source === selectedNode.id || edge.target === selectedNode.id);

                return (
                  <path
                    key={`${edge.source}-${edge.target}-${idx}`}
                    d={d}
                    fill="none"
                    className={active ? 'stroke-foreground/70' : 'stroke-border'}
                    strokeWidth={active ? 1.8 : 1.1}
                    strokeOpacity={active ? 0.95 : 0.65}
                  />
                );
              })}
            </svg>

            {/* Draggable Notion-Style Node Cards */}
            {visibleNodes.map((node) => {
              const pos = getPos(node.id);
              const meta = kindMeta(node.nodeType);
              const isSelected = selectedNode?.id === node.id;
              const isNeighbor = connectedIds.has(node.id);

              return (
                <div
                  key={node.id}
                  data-node-card
                  style={{
                    width: CARD_W,
                    minHeight: CARD_H,
                    transform: `translate(${pos.x}px, ${pos.y}px)`,
                    opacity: selectedNode && !isNeighbor ? 0.38 : 1,
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedId(node.id);
                    dragRef.current = {
                      mode: 'node',
                      nodeId: node.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: pos.x,
                      origY: pos.y,
                    };
                  }}
                  className={`absolute left-0 top-0 select-none rounded-lg border bg-card px-3 py-2 shadow-sm transition-shadow ${
                    isSelected
                      ? 'z-20 border-foreground shadow-md ring-1 ring-foreground/20'
                      : 'z-10 border-border/80 hover:border-foreground/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: meta.dot }}
                    />
                    <span className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
                      {meta.label}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-medium leading-tight text-foreground">
                    {node.label}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Clean Notion-Style Peek Inspector */}
        <aside className="coop-surface flex flex-col justify-between rounded-xl p-4">
          {selectedNode ? (
            <div className="space-y-3">
              <div>
                <Badge variant="outline">{kindMeta(selectedNode.nodeType).label}</Badge>
                <h4 className="mt-2 font-serif text-base font-semibold leading-snug">
                  {selectedNode.label}
                </h4>
                {selectedNode.summary && (
                  <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                    {selectedNode.summary}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 border-t border-border/60 pt-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Backlinks ({selectedEdges.length})
                </p>
                <div className="max-h-44 space-y-1 overflow-y-auto text-xs">
                  {selectedEdges.map((edge, idx) => {
                    const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                    const other = visibleNodes.find((n) => n.id === otherId);
                    return (
                      <button
                        key={`${otherId}-${idx}`}
                        type="button"
                        onClick={() => setSelectedId(otherId)}
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted"
                      >
                        <span className="truncate font-medium text-foreground">
                          {other?.label ?? otherId}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {edge.relationship}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {selectedNode && onAskAboutNode && (
            <Button
              size="sm"
              className="mt-4 h-8 w-full gap-1.5 text-xs"
              onClick={() => onAskAboutNode(selectedNode)}
            >
              <TerminalWindow className="h-3.5 w-3.5" />
              Ask Copilot
            </Button>
          )}
        </aside>
      </div>
    </div>
  );
}
