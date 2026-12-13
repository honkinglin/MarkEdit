import { messages } from '../i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { layoutGraph, linkGraph } from '../lib/graph';
import type { GraphInput } from '../lib/graph';

const PADDING = 60;
const MIN_WIDTH = 560;
/** Width to height of the canvas. */
const ASPECT = 1.6;

/**
 * The document map: every document as a dot, every [[link]] as a line. Dots are
 * links, so the map works with Tab and Enter as well as the pointer.
 */
export function GraphDialog({
  open,
  documents,
  activeId,
  onOpenDocument,
  onClose,
}: {
  open: boolean;
  documents: readonly GraphInput[];
  activeId: string | null;
  onOpenDocument: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [linkedOnly, setLinkedOnly] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(
    null,
  );

  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setFocus(null);
    dialog.current?.showModal();
  }, [open]);

  // Only recomputed while open: the layout costs more than a render.
  const graph = useMemo(() => {
    if (!open) return null;
    const { nodes, edges } = linkGraph(documents);
    const shown = linkedOnly ? nodes.filter((node) => node.incoming + node.outgoing > 0) : nodes;
    layoutGraph(shown, edges);
    const xs = shown.map((node) => node.x);
    const ys = shown.map((node) => node.y);
    const left = shown.length ? Math.min(...xs) - PADDING : -PADDING;
    const top = shown.length ? Math.min(...ys) - PADDING : -PADDING;
    const right = shown.length ? Math.max(...xs) + PADDING : PADDING;
    const bottom = shown.length ? Math.max(...ys) + PADDING : PADDING;
    // A small library keeps its natural size instead of being blown up; the
    // box also matches the canvas shape so the map fills it.
    let width = Math.max(right - left, MIN_WIDTH);
    let height = Math.max(bottom - top, MIN_WIDTH / ASPECT);
    if (width / height < ASPECT) width = height * ASPECT;
    else height = width / ASPECT;
    const box = {
      x: (left + right) / 2 - width / 2,
      y: (top + bottom) / 2 - height / 2,
      width,
      height,
    };
    const byId = new Map(shown.map((node) => [node.id, node]));
    return {
      nodes: shown,
      edges: edges.filter((edge) => byId.has(edge.from) && byId.has(edge.to)),
      byId,
      box,
    };
  }, [open, documents, linkedOnly]);

  const neighbours = useMemo(() => {
    if (!graph || !focus) return null;
    const near = new Set([focus]);
    for (const edge of graph.edges) {
      if (edge.from === focus) near.add(edge.to);
      if (edge.to === focus) near.add(edge.from);
    }
    return near;
  }, [graph, focus]);

  const viewBox = graph
    ? (() => {
        const width = graph.box.width / zoom;
        const height = graph.box.height / zoom;
        const x = graph.box.x + (graph.box.width - width) / 2 - pan.x;
        const y = graph.box.y + (graph.box.height - height) / 2 - pan.y;
        return `${x} ${y} ${width} ${height}`;
      })()
    : '0 0 1 1';
  const clampZoom = (value: number) => Math.min(6, Math.max(0.4, value));

  function startPan(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, moved: false };
  }
  function movePan(event: ReactPointerEvent<SVGSVGElement>) {
    const start = drag.current;
    if (!start || !graph) return;
    const svg = event.currentTarget.getBoundingClientRect();
    // Screen pixels to map units at the current zoom.
    const scale = graph.box.width / zoom / Math.max(1, svg.width);
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (!start.moved && Math.hypot(x, y) < 4) return;
    if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
    start.moved = true;
    setPan({ x: start.panX + x * scale, y: start.panY + y * scale });
  }
  function wheel(event: ReactWheelEvent<SVGSVGElement>) {
    setZoom((value) => clampZoom(value * (event.deltaY < 0 ? 1.15 : 1 / 1.15)));
  }

  const label = (name: string) => name || messages.untitled;
  const linkedCount = graph?.edges.length ?? 0;

  return (
    <dialog
      ref={dialog}
      className="command-dialog graph-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{messages.documentMap}</h2>
        <button aria-label={messages.close} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="graph-toolbar">
        <p className="graph-summary">
          {messages.documentMapSummary(graph?.nodes.length ?? 0, linkedCount)}
        </p>
        <label>
          <input
            type="checkbox"
            checked={linkedOnly}
            onChange={(event) => setLinkedOnly(event.target.checked)}
          />
          {messages.onlyLinkedDocuments}
        </label>
        <span className="graph-zoom">
          <button
            className="icon-button"
            aria-label={messages.zoomOut}
            onClick={() => setZoom((value) => clampZoom(value / 1.3))}
          >
            <Minus size={15} />
          </button>
          <button
            className="icon-button"
            aria-label={messages.zoomIn}
            onClick={() => setZoom((value) => clampZoom(value * 1.3))}
          >
            <Plus size={15} />
          </button>
        </span>
      </div>
      {graph && graph.nodes.length > 0 ? (
        <svg
          className={`graph-canvas${neighbours ? ' has-focus' : ''}`}
          viewBox={viewBox}
          role="group"
          aria-label={messages.documentMap}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={() => {
            // A drag that moved the map should not also open a document.
            setTimeout(() => (drag.current = null));
          }}
          onWheel={wheel}
        >
          <g className="graph-edges" aria-hidden="true">
            {graph.edges.map((edge) => {
              const from = graph.byId.get(edge.from)!;
              const to = graph.byId.get(edge.to)!;
              const near = neighbours?.has(edge.from) && neighbours.has(edge.to);
              return (
                <line
                  key={`${edge.from}>${edge.to}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  className={near ? 'is-near' : undefined}
                />
              );
            })}
          </g>
          {graph.nodes.map((node) => {
            const degree = node.incoming + node.outgoing;
            const radius = Math.min(14, 5 + Math.sqrt(degree) * 2.5);
            return (
              <a
                key={node.id}
                href={`#/doc/${node.id}`}
                className={`graph-node${node.id === activeId ? ' is-active' : ''}${
                  neighbours && !neighbours.has(node.id) ? ' is-far' : ''
                }`}
                aria-label={messages.mapNodeLabel(
                  label(node.name),
                  node.folder,
                  node.outgoing,
                  node.incoming,
                )}
                onFocus={() => setFocus(node.id)}
                onBlur={() => setFocus(null)}
                onPointerEnter={() => setFocus(node.id)}
                onPointerLeave={() => setFocus(null)}
                onClick={(event) => {
                  event.preventDefault();
                  if (drag.current?.moved) return;
                  onOpenDocument(node.id);
                  onClose();
                }}
              >
                <circle cx={node.x} cy={node.y} r={radius} />
                <text x={node.x} y={node.y + radius + 13} textAnchor="middle">
                  {label(node.name)}
                </text>
              </a>
            );
          })}
        </svg>
      ) : (
        <p className="empty-hint">{messages.noDocumentsToMap}</p>
      )}
      <p className="graph-hint">{messages.documentMapHint}</p>
    </dialog>
  );
}
