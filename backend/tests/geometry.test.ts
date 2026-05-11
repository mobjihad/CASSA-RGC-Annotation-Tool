import { aggregateAnnotations, centroid, kMeansAverage, openingAngleDeg, type AggregateInputAnnotation } from '../src/utils/geometry';

describe('openingAngleDeg', () => {
  test('returns null with fewer than two tails', () => {
    expect(openingAngleDeg({ x: 0, y: 0 }, null, null)).toBeNull();
    expect(openingAngleDeg({ x: 0, y: 0 }, { x: 1, y: 0 }, null)).toBeNull();
  });

  test('90 deg between perpendicular tails', () => {
    expect(openingAngleDeg({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90, 6);
  });

  test('180 deg for opposite tails', () => {
    expect(openingAngleDeg({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -1, y: 0 })).toBeCloseTo(180, 6);
  });

  test('returns null when a tail coincides with core', () => {
    expect(openingAngleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
  });
});

describe('centroid', () => {
  test('null on empty input', () => {
    expect(centroid([])).toBeNull();
  });
  test('averages coordinates', () => {
    expect(centroid([{ x: 0, y: 0 }, { x: 2, y: 4 }])).toEqual({ x: 1, y: 2 });
  });
});

describe('kMeansAverage', () => {
  test('returns [] for k=0 or empty', () => {
    expect(kMeansAverage([], 2)).toEqual([]);
    expect(kMeansAverage([{ x: 1, y: 1 }], 0)).toEqual([]);
  });

  test('k=1 returns centroid', () => {
    const c = kMeansAverage([{ x: 0, y: 0 }, { x: 4, y: 4 }], 1);
    expect(c).toHaveLength(1);
    expect(c[0]).toEqual({ x: 2, y: 2 });
  });

  test('k=2 splits two clear clusters', () => {
    const points = [
      { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 },
      { x: 100, y: 100 }, { x: 101, y: 99 }, { x: 99, y: 101 }
    ];
    const out = kMeansAverage(points, 2);
    expect(out).toHaveLength(2);
    expect(out[0].x).toBeLessThan(50);
    expect(out[1].x).toBeGreaterThan(50);
    expect(out[0].x).toBeCloseTo((0 + 1 + 0) / 3, 6);
    expect(out[1].x).toBeCloseTo((100 + 101 + 99) / 3, 6);
  });

  test('returns inputs unchanged when n <= k', () => {
    const out = kMeansAverage([{ x: 1, y: 2 }], 2);
    expect(out).toEqual([{ x: 1, y: 2 }]);
  });
});

const tA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const tB = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const u = (n: number) => `user${n}`.padEnd(24, '0');

describe('aggregateAnnotations', () => {
  test('matched 2-tail annotations average per cluster', () => {
    const ann: AggregateInputAnnotation[] = [
      { authorId: u(1), proposedTypeId: tA, coordinates: { core: { x: 50, y: 50 }, tail1: { x: 0, y: 0 }, tail2: { x: 100, y: 100 } } },
      { authorId: u(2), proposedTypeId: tA, coordinates: { core: { x: 52, y: 48 }, tail1: { x: 2, y: 2 }, tail2: { x: 98, y: 102 } } },
      { authorId: u(3), proposedTypeId: tA, coordinates: { core: { x: 48, y: 52 }, tail1: { x: -2, y: -2 }, tail2: { x: 102, y: 98 } } }
    ];
    const r = aggregateAnnotations(ann);
    expect(r.core).toEqual({ x: 50, y: 50 });
    expect(r.tails).toHaveLength(2);
    expect(r.tails[0].x).toBeCloseTo(0, 6);
    expect(r.tails[1].x).toBeCloseTo(100, 6);
    expect(r.tailCountMismatch).toBe(false);
    expect(r.isTie).toBe(false);
    expect(r.openingAngle).not.toBeNull();
    expect(r.voteBreakdown[0]).toMatchObject({ typeId: tA, count: 3, percentage: 100 });
  });

  test('mismatched tail counts: core averages over all, tails use mode count', () => {
    const ann: AggregateInputAnnotation[] = [
      { authorId: u(1), proposedTypeId: tA, coordinates: { core: { x: 0, y: 0 }, tail1: null, tail2: null } },
      { authorId: u(2), proposedTypeId: tB, coordinates: { core: { x: 10, y: 0 }, tail1: { x: 5, y: 5 }, tail2: { x: 15, y: 5 } } },
      { authorId: u(3), proposedTypeId: tB, coordinates: { core: { x: 20, y: 0 }, tail1: { x: 7, y: 5 }, tail2: { x: 17, y: 5 } } }
    ];
    const r = aggregateAnnotations(ann);
    expect(r.core).toEqual({ x: 10, y: 0 });
    expect(r.tails).toHaveLength(2);
    expect(r.tailCountMismatch).toBe(true);
    const xs = r.tails.map((t) => t.x).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(6, 6);
    expect(xs[1]).toBeCloseTo(16, 6);
  });

  test('mode 1: single-tail consensus', () => {
    const ann: AggregateInputAnnotation[] = [
      { authorId: u(1), proposedTypeId: tA, coordinates: { core: { x: 0, y: 0 }, tail1: { x: 4, y: 0 }, tail2: null } },
      { authorId: u(2), proposedTypeId: tA, coordinates: { core: { x: 0, y: 0 }, tail1: { x: 6, y: 0 }, tail2: null } },
      { authorId: u(3), proposedTypeId: tB, coordinates: { core: { x: 0, y: 0 }, tail1: { x: 100, y: 0 }, tail2: { x: 200, y: 0 } } }
    ];
    const r = aggregateAnnotations(ann);
    expect(r.tails).toHaveLength(1);
    expect(r.tails[0].x).toBeCloseTo(5, 6);
    expect(r.tailCountMismatch).toBe(true);
    expect(r.openingAngle).toBeNull();
  });

  test('all core-only: no tails, no opening angle, no mismatch', () => {
    const ann: AggregateInputAnnotation[] = [
      { authorId: u(1), proposedTypeId: tA, coordinates: { core: { x: 0, y: 0 }, tail1: null, tail2: null } },
      { authorId: u(2), proposedTypeId: tA, coordinates: { core: { x: 4, y: 4 }, tail1: null, tail2: null } }
    ];
    const r = aggregateAnnotations(ann);
    expect(r.core).toEqual({ x: 2, y: 2 });
    expect(r.tails).toEqual([]);
    expect(r.openingAngle).toBeNull();
    expect(r.tailCountMismatch).toBe(false);
  });

  test('tie detection on equal-vote types', () => {
    const ann: AggregateInputAnnotation[] = [
      { authorId: u(1), proposedTypeId: tA, coordinates: null },
      { authorId: u(2), proposedTypeId: tB, coordinates: null }
    ];
    const r = aggregateAnnotations(ann);
    expect(r.isTie).toBe(true);
    expect(r.voteBreakdown).toHaveLength(2);
    expect(r.voteBreakdown.every((v) => v.percentage === 50)).toBe(true);
  });

  test('majority detection no tie', () => {
    const ann: AggregateInputAnnotation[] = [
      { authorId: u(1), proposedTypeId: tA, coordinates: null },
      { authorId: u(2), proposedTypeId: tA, coordinates: null },
      { authorId: u(3), proposedTypeId: tB, coordinates: null }
    ];
    const r = aggregateAnnotations(ann);
    expect(r.isTie).toBe(false);
    expect(r.voteBreakdown[0].typeId).toBe(tA);
    expect(r.voteBreakdown[0].percentage).toBeCloseTo(66.6667, 3);
  });

  test('null coordinates contribute to votes only, not core', () => {
    const ann: AggregateInputAnnotation[] = [
      { authorId: u(1), proposedTypeId: tA, coordinates: null },
      { authorId: u(2), proposedTypeId: tA, coordinates: { core: { x: 10, y: 10 }, tail1: null, tail2: null } }
    ];
    const r = aggregateAnnotations(ann);
    expect(r.core).toEqual({ x: 10, y: 10 });
  });
});
