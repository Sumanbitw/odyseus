import { Icon, type IconName } from './Icon';

type Pt = [number, number];

/** Smooth curve through points (Catmull-Rom → Bézier), same as the deck. */
export function smooth(p: Pt[]): string {
  return p.reduce((d, pt, i) => {
    if (!i) return `M${pt[0]} ${pt[1]}`;
    const a = p[i - 2] || p[i - 1], b = p[i - 1], c = pt, e = p[i + 1] || pt, t = 6;
    return `${d} C${b[0] + (c[0] - a[0]) / t} ${b[1] + (c[1] - a[1]) / t}, ${c[0] - (e[0] - b[0]) / t} ${c[1] - (e[1] - b[1]) / t}, ${c[0]} ${c[1]}`;
  }, '');
}

const W = 1600;

interface WP { label: string; x: number; y: number; sub?: string }

/** The winding dotted path with waypoints from the Odyssey welcome screen. */
export function JourneyPath({ points, height = 300, dark = false, icons }: { points: WP[]; height?: number; dark?: boolean; icons?: IconName[] }) {
  const pts = points.map((p) => [p.x, p.y] as Pt);
  const d = smooth(pts);
  const pct = (x: number) => `${(x / W) * 100}%`;
  return (
    <div className={`journey ${dark ? 'dark' : ''}`} style={{ height }}>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={d} className="j-dots" vectorEffect="non-scaling-stroke" />
        <path d={d} className="j-solid" vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map((p, i) => {
        const end = i === points.length - 1;
        const prev = points[i - 1], next = points[i + 1];
        const peak = (!prev || p.y < prev.y) && (!next || p.y < next.y);
        const ly = peak ? p.y - (end ? 96 : 62) : p.y + (end ? 52 : 30);
        return (
          <div key={p.label}>
            <span className={`wp ${end ? 'end' : ''}`} style={{ left: pct(p.x), top: p.y }}>
              {end ? <Icon name="sparkle" size={26} /> : icons?.[i] ? <Icon name={icons[i]} size={12} /> : null}
            </span>
            <span className="wpl" style={{ left: pct(p.x), top: ly }}>
              {p.label}
              {p.sub && <small>{p.sub}</small>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
