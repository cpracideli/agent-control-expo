// Layout do grafo de memórias (portado de pages/MemoryGraph.jsx): força simples + âncoras por grupo, calculado em JS.
export const GW = 900, GH = 640;
export type GKey = 'person' | 'project' | 'fact' | 'ref';
export const GROUPS: Record<GKey, { label: string; color: string }> = {
  person: { label: 'Pessoas', color: '#ff9f0a' }, project: { label: 'Projetos', color: '#0a84ff' },
  fact: { label: 'Fatos', color: '#30d158' }, ref: { label: 'Referências', color: '#bf5af2' },
};
export const groupOf = (x: any): GKey => (x?.area === 'people' || /^contato-/.test(String(x?.file || '')) || x?.type === 'user' ? 'person' : x?.type === 'project' ? 'project' : x?.type === 'reference' ? 'ref' : 'fact');
export const labelOf = (x: any) => String(x?.name || x?.file || 'Sem nome');

export type GNode = { id: string; x: number; y: number; vx: number; vy: number; item: any; g: GKey; deg: number };

export function layoutGraph(items: any[]): { nodes: GNode[]; E: [number, number][] } {
  if (!Array.isArray(items) || !items.length) return { nodes: [], E: [] };
  const W = GW, H = GH;
  const nodes: GNode[] = items.map((x, i) => ({ id: String(x?.file || i), x: W / 2 + Math.cos(i * 2.4) * (80 + (i % 9) * 30), y: H / 2 + Math.sin(i * 2.4) * (80 + (i % 9) * 30), vx: 0, vy: 0, item: x, g: groupOf(x), deg: 0 }));
  const byName = new Map<string, string>();
  for (const x of items) {
    const file = String(x?.file || '');
    if (!file) continue;
    const name = String(x?.name || '').trim().toLowerCase();
    const stem = file.replace(/\.md$/i, '').toLowerCase();
    if (name) byName.set(name, file);
    byName.set(file.toLowerCase(), file);
    if (stem) byName.set(stem, file);
  }
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const edges = new Set<string>();
  for (const x of items) {
    const src = String(x?.file || '');
    for (const m of String(x?.body || '').matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) {
      const target = byName.get(m[1].trim().toLowerCase());
      if (target && target !== src) edges.add([src, target].sort().join('|'));
    }
  }
  const E = [...edges].map((e) => e.split('|')).filter(([a, b]) => idx.has(a) && idx.has(b)).map(([a, b]) => [idx.get(a)!, idx.get(b)!] as [number, number]);
  const deg = nodes.map(() => 0); E.forEach(([a, b]) => { deg[a]++; deg[b]++; }); nodes.forEach((n, i) => { n.deg = deg[i]; });
  const anchors: Record<GKey, [number, number]> = { person: [W * 0.25, H * 0.3], project: [W * 0.75, H * 0.3], fact: [W * 0.3, H * 0.75], ref: [W * 0.75, H * 0.75] };
  const iters = nodes.length <= 40 ? 220 : nodes.length <= 100 ? 120 : Math.max(40, Math.round(9000 / nodes.length));
  for (let it = 0; it < iters; it++) {
    const k = 1 - it / iters;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j]; let dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy + 0.1, d = Math.sqrt(d2);
      const f = Math.min(2600 / d2, 4); dx = (dx / d) * f; dy = (dy / d) * f; a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy;
    }
    for (const [i, j] of E) { const a = nodes[i], b = nodes[j]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) + 0.1; const f = (d - 90) * 0.02; a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f; }
    for (const n of nodes) { const [ax, ay] = anchors[n.g]; n.vx += (ax - n.x) * 0.006; n.vy += (ay - n.y) * 0.006; n.x += n.vx * 0.5 * k; n.y += n.vy * 0.5 * k; n.vx *= 0.8; n.vy *= 0.8; n.x = Math.max(30, Math.min(W - 30, n.x)); n.y = Math.max(30, Math.min(H - 30, n.y)); }
  }
  return { nodes, E };
}
