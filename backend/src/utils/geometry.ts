export interface Point { x: number; y: number; }

export function openingAngleDeg(core: Point, tail1?: Point | null, tail2?: Point | null): number | null {
  if (!tail1 || !tail2) return null;
  const v1 = { x: tail1.x - core.x, y: tail1.y - core.y };
  const v2 = { x: tail2.x - core.x, y: tail2.y - core.y };
  const m1 = Math.hypot(v1.x, v1.y);
  const m2 = Math.hypot(v2.x, v2.y);
  if (m1 === 0 || m2 === 0) return null;
  const cos = Math.min(1, Math.max(-1, (v1.x * v2.x + v1.y * v2.y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export function centroid(points: Point[]): Point | null {
  if (points.length === 0) return null;
  let sx = 0, sy = 0;
  for (const p of points) { sx += p.x; sy += p.y; }
  return { x: sx / points.length, y: sy / points.length };
}

export function kMeansAverage(points: Point[], k: number): Point[] {
  if (k <= 0 || points.length === 0) return [];
  if (k === 1) {
    const c = centroid(points);
    return c ? [c] : [];
  }
  if (points.length <= k) return points.map((p) => ({ ...p }));

  const seeds: Point[] = [points[0]];
  while (seeds.length < k) {
    let best = points[0];
    let bestD = -1;
    for (const p of points) {
      let minD = Infinity;
      for (const s of seeds) {
        const d = dist2(p, s);
        if (d < minD) minD = d;
      }
      if (minD > bestD) { bestD = minD; best = p; }
    }
    seeds.push(best);
  }
  let centroids: Point[] = seeds.map((p) => ({ ...p }));

  for (let iter = 0; iter < 50; iter++) {
    const buckets: Point[][] = Array.from({ length: k }, () => []);
    for (const p of points) {
      let bi = 0;
      let bd = dist2(p, centroids[0]);
      for (let i = 1; i < k; i++) {
        const d = dist2(p, centroids[i]);
        if (d < bd) { bd = d; bi = i; }
      }
      buckets[bi].push(p);
    }
    const next = centroids.map((c, i) => centroid(buckets[i]) ?? c);
    let moved = false;
    for (let i = 0; i < k; i++) {
      if (next[i].x !== centroids[i].x || next[i].y !== centroids[i].y) { moved = true; break; }
    }
    centroids = next;
    if (!moved) break;
  }
  return centroids.sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
}

function modeNonZero(counts: number[]): number {
  const freq = new Map<number, number>();
  for (const c of counts) {
    if (c > 0) freq.set(c, (freq.get(c) ?? 0) + 1);
  }
  if (freq.size === 0) return 0;
  let bestK = 0;
  let bestF = -1;
  for (const [k, f] of freq) {
    if (f > bestF || (f === bestF && k > bestK)) { bestK = k; bestF = f; }
  }
  return bestK;
}

export interface AggregateInputAnnotation {
  authorId: string;
  proposedTypeId: string;
  coordinates: { core: Point; tail1?: Point | null; tail2?: Point | null } | null;
}

export interface VoteBucket {
  typeId: string;
  count: number;
  percentage: number;
}

export interface AggregateResult {
  core: Point | null;
  tails: Point[];
  openingAngle: number | null;
  voteBreakdown: VoteBucket[];
  isTie: boolean;
  tailCountMismatch: boolean;
  contributorCount: number;
}

export function aggregateAnnotations(annotations: AggregateInputAnnotation[]): AggregateResult {
  const total = annotations.length;
  const voteCounts = new Map<string, number>();
  for (const a of annotations) voteCounts.set(a.proposedTypeId, (voteCounts.get(a.proposedTypeId) ?? 0) + 1);
  const voteBreakdown: VoteBucket[] = Array.from(voteCounts.entries())
    .map(([typeId, count]) => ({ typeId, count, percentage: total === 0 ? 0 : (count / total) * 100 }))
    .sort((a, b) => b.count - a.count || a.typeId.localeCompare(b.typeId));
  const top = voteBreakdown[0]?.count ?? 0;
  const isTie = voteBreakdown.filter((v) => v.count === top).length > 1 && top > 0;

  const cores: Point[] = [];
  const tailCounts: number[] = [];
  const tailsByCount = new Map<number, Point[]>();
  for (const a of annotations) {
    if (!a.coordinates) { tailCounts.push(0); continue; }
    cores.push(a.coordinates.core);
    const tails: Point[] = [];
    if (a.coordinates.tail1) tails.push(a.coordinates.tail1);
    if (a.coordinates.tail2) tails.push(a.coordinates.tail2);
    tailCounts.push(tails.length);
    if (tails.length > 0) {
      const bucket = tailsByCount.get(tails.length) ?? [];
      bucket.push(...tails);
      tailsByCount.set(tails.length, bucket);
    }
  }

  const distinctCounts = new Set(tailCounts);
  const tailCountMismatch = distinctCounts.size > 1;
  const k = modeNonZero(tailCounts);
  const tailPool = tailsByCount.get(k) ?? [];
  const tails = kMeansAverage(tailPool, k);
  const core = centroid(cores);

  let openingAngle: number | null = null;
  if (core && tails.length === 2) openingAngle = openingAngleDeg(core, tails[0], tails[1]);

  return { core, tails, openingAngle, voteBreakdown, isTie, tailCountMismatch, contributorCount: total };
}
