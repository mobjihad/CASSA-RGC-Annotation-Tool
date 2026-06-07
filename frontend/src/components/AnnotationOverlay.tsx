export interface OverlayPoint { x: number; y: number; }
export interface OverlayCoords { core: OverlayPoint | null; tail1: OverlayPoint | null; tail2: OverlayPoint | null; }

export function AnnotationOverlay({
  coords,
  color,
  coreRadius = 2.4,
  tailRadius = 2,
  strokeWidth = 1,
  opacity = 0.5
}: {
  coords: OverlayCoords;
  color: string;
  coreRadius?: number;
  tailRadius?: number;
  strokeWidth?: number;
  opacity?: number;
}) {
  const dot = (p: OverlayPoint | null, isCore: boolean, key: string) =>
    p && (
      <g key={key}>
        <circle cx={p.x * 100 + '%'} cy={p.y * 100 + '%'} r={isCore ? coreRadius : tailRadius} fill={color} stroke="white" strokeWidth={strokeWidth} />
        {isCore && <circle cx={p.x * 100 + '%'} cy={p.y * 100 + '%'} r="0.8" fill="white" />}
      </g>
    );
  const line = (a: OverlayPoint | null, b: OverlayPoint | null, key: string) =>
    a && b && (
      <line key={key} x1={a.x * 100 + '%'} y1={a.y * 100 + '%'} x2={b.x * 100 + '%'} y2={b.y * 100 + '%'} stroke={color} strokeWidth={strokeWidth} />
    );
  return (
    <g opacity={opacity} style={{ filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.45))' }}>
      {line(coords.core, coords.tail1, 'l1')}
      {line(coords.core, coords.tail2, 'l2')}
      {dot(coords.core, true, 'c')}
      {dot(coords.tail1, false, 't1')}
      {dot(coords.tail2, false, 't2')}
    </g>
  );
}

export function aggregateToCoords(agg: { core: OverlayPoint | null; tails: OverlayPoint[] } | null): OverlayCoords {
  if (!agg) return { core: null, tail1: null, tail2: null };
  return { core: agg.core, tail1: agg.tails[0] ?? null, tail2: agg.tails[1] ?? null };
}
