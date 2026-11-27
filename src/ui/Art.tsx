// Inline SVG art by artId (so CSS variables + currentColor tint it), with procedural fallbacks.
import { memo, useEffect, useState, type CSSProperties } from 'react';
import { Sigil } from './kit';

const loaders = import.meta.glob('../assets/art/**/*.svg', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const byId = new Map<string, () => Promise<string>>();
for (const [path, load] of Object.entries(loaders)) byId.set(path.split('/').pop()!.replace('.svg', ''), load);
const cache = new Map<string, string>();

export function hasArt(id?: string) {
  return !!id && byId.has(id);
}
export function allArtIds() {
  return [...byId.keys()].sort();
}

/** Strip anything that is not drawing (defence in depth; art-check also enforces this). */
function sanitise(svg: string) {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(".*?"|'.*?')/gi, '')
    .replace(/(href)\s*=\s*"(?!#)[^"]*"/gi, '');
}

export function useArt(id?: string) {
  const [svg, setSvg] = useState<string | null>(() => (id ? cache.get(id) ?? null : null));
  useEffect(() => {
    if (!id) return setSvg(null);
    if (cache.has(id)) return setSvg(cache.get(id)!);
    const load = byId.get(id);
    if (!load) return setSvg(null);
    let alive = true;
    load().then((raw) => {
      const s = sanitise(raw).replace('<svg', '<svg preserveAspectRatio="xMidYMid slice" width="100%" height="100%"');
      cache.set(id, s);
      if (alive) setSvg(s);
    });
    return () => { alive = false; };
  }, [id]);
  return svg;
}

export const Art = memo(function Art({ id, kind, label, style, className = '', seed }: { id?: string; kind: 'plate' | 'portrait' | 'token' | 'icon' | 'cover'; label?: string; style?: CSSProperties; className?: string; seed?: string }) {
  const svg = useArt(id);
  const base: CSSProperties = { width: '100%', height: '100%', position: 'relative', overflow: 'hidden', ...style };
  if (svg) return <div className={`art art-${kind} ${className}`} style={base} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />;
  return (
    <div className={`art art-${kind} art-fallback ${className}`} style={{ ...base, display: 'grid', placeItems: 'center', background: kind === 'plate' || kind === 'cover' ? 'radial-gradient(ellipse at 50% 30%, color-mix(in srgb, var(--tint) 35%, transparent), var(--ink) 70%)' : 'var(--night)' }} role="img" aria-label={label}>
      {kind === 'portrait' || kind === 'token' ? (
        <span className="caps" style={{ color: 'var(--gold)', fontSize: 'min(38cqw, 40px)', containerType: 'inline-size' }}>{(label ?? '?').slice(0, 1)}</span>
      ) : (
        <Sigil seed={seed ?? id ?? 'x'} size={kind === 'icon' ? 40 : 160} style={{ opacity: 0.55 }} />
      )}
    </div>
  );
});
