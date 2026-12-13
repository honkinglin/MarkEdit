/**
 * The document map: documents as nodes, [[links]] as edges, laid out by a small
 * force simulation (no dependencies). Starting points are fixed, so the same
 * library always gives the same picture.
 */
import { linkName, linkTargets } from './docLinks';
import { folderOf } from './folders';

export interface GraphInput {
  id: string;
  name: string;
  content: string;
  deletedAt: number | null;
  folder?: string;
}
export interface GraphNode {
  id: string;
  name: string;
  folder: string;
  x: number;
  y: number;
  /** Documents this one links to, and that link to it. */
  outgoing: number;
  incoming: number;
}
export interface GraphEdge {
  from: string;
  to: string;
}

export function linkGraph(documents: readonly GraphInput[]) {
  const open = documents.filter((doc) => doc.deletedAt === null);
  const byName = new Map<string, string>();
  for (const doc of open)
    if (!byName.has(linkName(doc.name))) byName.set(linkName(doc.name), doc.id);
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  for (const doc of open) {
    if (!doc.content.includes('[[')) continue;
    for (const target of linkTargets(doc.content)) {
      const to = byName.get(target);
      if (!to || to === doc.id || seen.has(`${doc.id}>${to}`)) continue;
      seen.add(`${doc.id}>${to}`);
      edges.push({ from: doc.id, to });
    }
  }
  const nodes: GraphNode[] = open.map((doc) => ({
    id: doc.id,
    name: doc.name.replace(/\.(md|markdown)$/i, ''),
    folder: folderOf(doc),
    x: 0,
    y: 0,
    outgoing: edges.filter((edge) => edge.from === doc.id).length,
    incoming: edges.filter((edge) => edge.to === doc.id).length,
  }));
  return { nodes, edges };
}

/** Positions nodes in place: linked ones pull together, all push apart, gravity keeps them near. */
export function layoutGraph(nodes: GraphNode[], edges: readonly GraphEdge[]) {
  const count = nodes.length;
  if (!count) return;
  const index = new Map(nodes.map((node, position) => [node.id, position]));
  // A sunflower spiral spreads the starting points evenly.
  const golden = Math.PI * (3 - Math.sqrt(5));
  nodes.forEach((node, position) => {
    const radius = 30 * Math.sqrt(position + 0.5);
    node.x = radius * Math.cos(position * golden);
    node.y = radius * Math.sin(position * golden);
  });
  const links = edges.flatMap((edge) => {
    const a = index.get(edge.from);
    const b = index.get(edge.to);
    return a === undefined || b === undefined ? [] : [[a, b] as const];
  });
  // Fewer rounds for large libraries keep the work near a few million steps.
  const rounds = Math.max(40, Math.min(300, Math.floor(6_000_000 / (count * count + 1))));
  const linked = new Uint8Array(count);
  for (const [a, b] of links) linked[a] = linked[b] = 1;
  const dx = new Float64Array(count);
  const dy = new Float64Array(count);
  for (let round = 0; round < rounds; round += 1) {
    const heat = 1 - round / rounds;
    dx.fill(0);
    dy.fill(0);
    for (let a = 0; a < count; a += 1)
      for (let b = a + 1; b < count; b += 1) {
        let x = nodes[a].x - nodes[b].x;
        let y = nodes[a].y - nodes[b].y;
        let distance = Math.hypot(x, y);
        if (distance < 0.01) {
          x = 0.01 * (a - b);
          y = 0.01;
          distance = Math.hypot(x, y);
        }
        const push = 5200 / (distance * distance);
        dx[a] += (x / distance) * push;
        dy[a] += (y / distance) * push;
        dx[b] -= (x / distance) * push;
        dy[b] -= (y / distance) * push;
      }
    for (const [a, b] of links) {
      const x = nodes[b].x - nodes[a].x;
      const y = nodes[b].y - nodes[a].y;
      const distance = Math.hypot(x, y) || 0.01;
      const pull = (distance - 130) * 0.06;
      dx[a] += (x / distance) * pull;
      dy[a] += (y / distance) * pull;
      dx[b] -= (x / distance) * pull;
      dy[b] -= (y / distance) * pull;
    }
    for (let a = 0; a < count; a += 1) {
      // Unlinked documents are held loosely, so they settle around the linked ones.
      const gravity = linked[a] ? 0.012 : 0.0035;
      dx[a] -= nodes[a].x * gravity;
      dy[a] -= nodes[a].y * gravity;
      // Limit each step so the layout settles instead of oscillating.
      const step = Math.hypot(dx[a], dy[a]);
      const limit = 30 * heat + 1;
      const scale = step > limit ? limit / step : 1;
      nodes[a].x += dx[a] * scale;
      nodes[a].y += dy[a] * scale;
    }
  }
}
