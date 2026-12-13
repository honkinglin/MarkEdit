import { describe, expect, it } from 'vitest';
import { layoutGraph, linkGraph } from './graph';

const doc = (id: string, name: string, content = '', deletedAt: number | null = null) => ({
  id,
  name,
  content,
  deletedAt,
});

describe('document map', () => {
  it('turns [[links]] into edges between open documents', () => {
    const { nodes, edges } = linkGraph([
      doc('a', 'Roadmap.md', 'See [[ideas]] and [[Ideas|again]], [[Missing]], [[Roadmap]].'),
      doc('b', 'Ideas.md', '`[[Roadmap]]` in code does not count.\n\n[[Old]]'),
      doc('c', 'Old.md', '', 1),
    ]);
    expect(edges).toEqual([{ from: 'a', to: 'b' }]);
    expect(nodes.map((node) => [node.name, node.outgoing, node.incoming])).toEqual([
      ['Roadmap', 1, 0],
      ['Ideas', 0, 1],
    ]);
  });

  it('lays out the same library the same way, with linked documents closer', () => {
    const library = [
      doc('a', 'A', '[[B]]'),
      doc('b', 'B', '[[C]]'),
      doc('c', 'C'),
      doc('d', 'D'),
      doc('e', 'E'),
    ];
    const first = linkGraph(library);
    const second = linkGraph(library);
    layoutGraph(first.nodes, first.edges);
    layoutGraph(second.nodes, second.edges);
    expect(first.nodes).toEqual(second.nodes);
    const at = (id: string) => first.nodes.find((node) => node.id === id)!;
    const distance = (a: string, b: string) => Math.hypot(at(a).x - at(b).x, at(a).y - at(b).y);
    expect(distance('a', 'b')).toBeLessThan(distance('a', 'd'));
    for (const node of first.nodes) expect(Number.isFinite(node.x + node.y)).toBe(true);
  });

  it('lays out a large library quickly', () => {
    const library = Array.from({ length: 800 }, (_, index) =>
      doc(String(index), `Doc ${index}`, `[[Doc ${(index * 7) % 800}]]`),
    );
    const { nodes, edges } = linkGraph(library);
    const start = performance.now();
    layoutGraph(nodes, edges);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
