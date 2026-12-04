'use client';

import { useMemo, useState } from 'react';
import { MagnifyingGlassMinus, MagnifyingGlassPlus, TerminalWindow } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { KnowledgeGraphNode, KnowledgeGraphSnapshot } from '@/lib/desktop/runtime';

const NODE_COLORS: Record<string, string> = {
  company: '#18181b',
  document: '#2563eb',
  memory: '#059669',
  lead: '#d97706',
  workflow: '#7c3aed',
  campaign: '#db2777',
  alert: '#dc2626',
};

function nodeColor(kind: string): string {
  return NODE_COLORS[kind.toLowerCase()] ?? '#64748b';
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
  const [zoom, setZoom] = useState(1);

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
    return filtered.slice(0, 48);
  }, [nodes, kindFilter]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const cx = 340;
    const cy = 200;
    const companyNode = visibleNodes.find((n) => n.nodeType === 'company') ?? visibleNodes[0];
    if (companyNode) {
      map.set(companyNode.id, { x: cx, y: cy });
    }
    const others = visibleNodes.filter((n) => n.id !== companyNode?.id);
    others.forEach((node, idx) => {
      const ring = idx < 12 ? 1 : idx < 28 ? 2 : 3;
      const ringItems = ring === 1 ? Math.min(others.length, 12) : ring === 2 ? Math.min(others.length - 12, 16) : Math.max(others.length - 28, 1);
      const posInRing = ring === 1 ? idx : ring === 2 ? idx - 12 : idx - 28;
      const angle = (posInRing / Math.max(ringItems, 1)) * Math.PI * 2 - Math.PI / 2;
      const rx = ring === 1 ? 120 : ring === 2 ? 215 : 295;
      const ry = ring === 1 ? 82 : ring === 2 ? 140 : 178;
      map.set(node.id, {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      });
    });
    return map;
  }, [visibleNodes]);

  const visibleEdges = useMemo(
    () => edges.filter((e) => positions.has(e.source) && positions.has(e.target)).slice(0, 80),
    [edges, positions]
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
    return visibleEdges.filter(
      (e) => e.source === selectedNode.id || e.target === selectedNode.id
    );
  }, [selectedNode, visibleEdges]);

  if (nodes.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
        Add company profile details, files, or prospects to populate the spatial knowledge graph.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                kindFilter === k
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            className="h-7 w-7"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
          >
            <MagnifyingGlassMinus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-11 text-center font-mono text-[11px] text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            size="icon"
            variant="outline"
            className="h-7 w-7"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))}
          >
            <MagnifyingGlassPlus className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_270px]">
        <div className="overflow-hidden rounded-lg border border-border/60 bg-background">
          <svg viewBox="0 0 680 400" className="h-[340px] w-full select-none">
            <g transform={`translate(${340 * (1 - zoom)}, ${200 * (1 - zoom)}) scale(${zoom})`}>
              {visibleEdges.map((edge, i) => {
                const src = positions.get(edge.source);
                const tgt = positions.get(edge.target);
                if (!src || !tgt) return null;
                const active =
                  selectedNode &&
                  (edge.source === selectedNode.id || edge.target === selectedNode.id);
                return (
                  <line
                    key={`${edge.source}-${edge.target}-${i}`}
                    x1={src.x}
                    y1={src.y}
                    x2={tgt.x}
                    y2={tgt.y}
                    className={active ? 'stroke-foreground/70' : 'stroke-border'}
                    strokeWidth={active ? 1.6 : 0.9}
                    strokeOpacity={active ? 0.9 : 0.5}
                  />
                );
              })}

              {visibleNodes.map((node) => {
                const pos = positions.get(node.id);
                if (!pos) return null;
                const isSelected = selectedNode?.id === node.id;
                const isNeighbor = connectedIds.has(node.id);
                const r = node.nodeType === 'company' ? 14 : isSelected ? 10 : 7;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    className="cursor-pointer"
                    style={{ opacity: selectedNode && !isNeighbor ? 0.3 : 1 }}
                    onClick={() => setSelectedId(node.id)}
                  >
                    <circle
                      r={r}
                      fill={nodeColor(node.nodeType)}
                      className={isSelected ? 'stroke-foreground' : 'stroke-background'}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      y={r + 12}
                      textAnchor="middle"
                      className="fill-foreground text-[9px] font-medium"
                    >
                      {node.label.length > 18 ? `${node.label.slice(0, 17)}…` : node.label}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        <aside className="flex flex-col justify-between rounded-lg border border-border/60 bg-card p-4">
          {selectedNode ? (
            <div className="space-y-3">
              <div>
                <Badge variant="outline" className="capitalize">
                  {selectedNode.nodeType}
                </Badge>
                <h4 className="mt-2 font-medium leading-snug">{selectedNode.label}</h4>
                {selectedNode.summary && (
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {selectedNode.summary}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Connections ({selectedEdges.length})
                </p>
                <div className="max-h-36 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                  {selectedEdges.slice(0, 8).map((edge, idx) => {
                    const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                    const other = visibleNodes.find((n) => n.id === otherId);
                    return (
                      <button
                        key={`${otherId}-${idx}`}
                        type="button"
                        onClick={() => setSelectedId(otherId)}
                        className="block w-full truncate rounded px-1.5 py-1 text-left hover:bg-muted"
                      >
                        <span className="font-mono text-[10px]">{edge.relationship}</span>{' '}
                        <span className="text-foreground">{other?.label ?? otherId}</span>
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
              className="mt-4 w-full"
              onClick={() => onAskAboutNode(selectedNode)}
            >
              <TerminalWindow className="mr-1.5 h-3.5 w-3.5" />
              Ask Copilot about node
            </Button>
          )}
        </aside>
      </div>
    </div>
  );
}
