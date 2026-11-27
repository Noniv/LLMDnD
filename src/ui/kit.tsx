// Ornament kit: SVG components in the dark-alchemy line style. All strokes use currentColor.
import { useEffect, useId, useMemo, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';

/* ───────── Frame: notched panel with finial dots ───────── */
export function Frame({ children, variant = 'panel', className = '', style, draw = false, onClick }: { children?: ReactNode; variant?: 'panel' | 'card' | 'modal'; className?: string; style?: CSSProperties; draw?: boolean; onClick?: () => void }) {
  return (
    <div className={`frame frame-${variant} ${className}`} style={style} onClick={onClick}>
      <svg className={`frame-svg ${draw ? 'draw' : ''}`} preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden>
        <path d="M3,0.6 H97 L99.4,3 V97 L97,99.4 H3 L0.6,97 V3 Z" fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {variant !== 'card' && <path d="M5,2.2 H95 L97.8,5 V95 L95,97.8 H5 L2.2,95 V5 Z" fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {variant !== 'card' && <Finials />}
      {children}
    </div>
  );
}
function Finials() {
  const s: CSSProperties = { position: 'absolute', width: 5, height: 5, borderRadius: '50%', background: 'var(--gold)', pointerEvents: 'none' };
  return (
    <>
      <i style={{ ...s, left: '50%', top: -1.5, transform: 'translateX(-50%)' }} />
      <i style={{ ...s, left: '50%', bottom: -1.5, transform: 'translateX(-50%)' }} />
    </>
  );
}

/* ───────── Divider ───────── */
export function Divider({ variant = 'plain', className = '', style }: { variant?: 'plain' | 'crescent' | 'eye' | 'knot'; className?: string; style?: CSSProperties }) {
  return (
    <svg className={className} style={{ width: '100%', height: 18, color: 'var(--gold-dim)', ...style }} viewBox="0 0 300 18" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1">
        <path d="M6 9 H128 M172 9 H294" />
        <circle cx="4" cy="9" r="1.6" fill="currentColor" />
        <circle cx="296" cy="9" r="1.6" fill="currentColor" />
        {variant === 'plain' && <path d="M140 9 l10 -5 l10 5 l-10 5 z" />}
        {variant === 'crescent' && (
          <>
            <path d="M144 3 a7 7 0 1 0 0 12 a5.5 5.5 0 1 1 0 -12 z" fill="currentColor" stroke="none" />
            <circle cx="156" cy="9" r="2" />
            <path d="M128 9 h8 M164 9 h8" />
          </>
        )}
        {variant === 'eye' && (
          <>
            <path d="M132 9 Q150 -2 168 9 Q150 20 132 9 Z" />
            <circle cx="150" cy="9" r="3" fill="currentColor" />
          </>
        )}
        {variant === 'knot' && <path d="M135 9 c5 -8 10 8 15 0 s10 -8 15 0 M135 9 c5 8 10 -8 15 0 s10 8 15 0" />}
      </g>
    </svg>
  );
}

/* ───────── Button: three shapes copied from the reference sheet ───────── */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'pill' | 'crescent'; block?: boolean; small?: boolean; danger?: boolean };
export function Button({ variant = 'ghost', block, small, danger, className = '', children, ...rest }: BtnProps) {
  const cls = `btn ${variant === 'primary' ? 'primary' : 'ghost'} ${block ? 'block' : ''} ${small ? 'small' : ''} ${danger ? 'danger' : ''} ${className}`;
  return (
    <button className={cls} {...rest}>
      <BtnShape variant={variant} />
      <span>{children}</span>
    </button>
  );
}
function BtnShape({ variant }: { variant: BtnProps['variant'] }) {
  // viewBox stretched; stroke stays 1px via vectorEffect
  const common = { vectorEffect: 'non-scaling-stroke' as const };
  if (variant === 'pill')
    return (
      <svg className="btn-shape" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden>
        <path className="fill" d="M24 2 H176 A22 22 0 0 1 176 46 H24 A22 22 0 0 1 24 2 Z" fill="none" />
        <path d="M24 2 H176 A22 22 0 0 1 176 46 H24 A22 22 0 0 1 24 2 Z" fill="none" stroke="currentColor" strokeWidth="1" {...common} />
        <path d="M24 6 H176 A18 18 0 0 1 176 42 H24 A18 18 0 0 1 24 6 Z" fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth="1" {...common} />
      </svg>
    );
  if (variant === 'crescent')
    return (
      <svg className="btn-shape" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden>
        <path className="fill" d="M14 4 H186 Q198 24 186 44 H14 Q2 24 14 4 Z" fill="none" />
        <path d="M14 4 H186 Q198 24 186 44 H14 Q2 24 14 4 Z" fill="none" stroke="currentColor" strokeWidth="1" {...common} />
        <path d="M8 4 Q-6 24 8 44 M192 4 Q206 24 192 44" fill="none" stroke="currentColor" strokeWidth="1" {...common} />
      </svg>
    );
  // primary / ghost: notched plate with side tabs
  return (
    <svg className="btn-shape" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden>
      <path className="fill" d="M10 2 H190 L198 10 V38 L190 46 H10 L2 38 V10 Z" fill="none" />
      <path d="M10 2 H190 L198 10 V38 L190 46 H10 L2 38 V10 Z" fill="none" stroke="currentColor" strokeWidth="1" {...common} />
      <path d="M12 6 H188 L194 12 V36 L188 42 H12 L6 36 V12 Z" fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="1" {...common} />
    </svg>
  );
}

/* ───────── Medallion: circular portrait frame with rune ring + status ring ───────── */
export function Medallion({ size = 56, children, ring, ringColor = 'var(--gold)', status, pulse, dim, label, onClick, title }: { size?: number; children?: ReactNode; ring?: number; ringColor?: string; status?: 'direct' | 'relay' | 'lost' | 'local'; pulse?: boolean; dim?: boolean; label?: string; onClick?: () => void; title?: string }) {
  const r = 46;
  const C = 2 * Math.PI * r;
  const ticks = useMemo(() => Array.from({ length: 24 }, (_, i) => i), []);
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} title={title} aria-label={label ?? title} style={{ position: 'relative', width: size, height: size, flex: 'none', opacity: dim ? 0.45 : 1, filter: dim ? 'grayscale(.7)' : undefined }} className={pulse ? 'medal-pulse' : undefined}>
      <div style={{ position: 'absolute', inset: '12%', borderRadius: '50%', overflow: 'hidden', background: 'var(--night)' }}>{children}</div>
      <svg viewBox="0 0 100 100" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', color: 'var(--gold-dim)', overflow: 'visible' }} aria-hidden>
        <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="1.2" />
        {ticks.map((i) => (
          <line key={i} x1="50" y1="2.5" x2="50" y2={i % 6 === 0 ? 7 : 5} stroke="currentColor" strokeWidth="1" transform={`rotate(${i * 15} 50 50)`} />
        ))}
        {ring !== undefined && (
          <circle cx="50" cy="50" r={r} fill="none" stroke={ringColor} strokeWidth="3.2" strokeDasharray={`${Math.max(0, Math.min(1, ring)) * C} ${C}`} transform="rotate(-90 50 50)" strokeLinecap="round" style={{ transition: 'stroke-dasharray 500ms var(--ease), stroke 300ms' }} />
        )}
      </svg>
      {status && (
        <i
          title={status}
          style={{ position: 'absolute', right: '4%', bottom: '4%', width: Math.max(8, size * 0.16), height: Math.max(8, size * 0.16), borderRadius: '50%', border: '2px solid var(--ink)', background: status === 'lost' ? 'var(--ember)' : status === 'relay' ? 'var(--gold)' : 'var(--verdigris)' }}
        />
      )}
    </Tag>
  );
}

/* ───────── Sigil: procedural circle glyph from a seed ───────── */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function Sigil({ seed, size = 120, spin = false, draw = false, progress, style, className = '' }: { seed: string; size?: number; spin?: boolean; draw?: boolean; progress?: number; style?: CSSProperties; className?: string }) {
  const id = useId().replace(/:/g, '');
  const parts = useMemo(() => {
    let h = hash(seed);
    const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), (h % 1000) / 1000);
    const spokes = 3 + Math.floor(rnd() * 5);
    const inner = 18 + rnd() * 12;
    const crescents = rnd() > 0.4;
    const tri = rnd() > 0.5;
    const dots = 6 + Math.floor(rnd() * 10);
    const off = rnd() * 360;
    return { spokes, inner, crescents, tri, dots, off };
  }, [seed]);
  const C = 2 * Math.PI * 47;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`${className} ${draw ? 'sigil-draw' : ''}`} style={{ color: 'var(--gold)', overflow: 'visible', ...style }} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="0.8" strokeLinecap="round">
        <circle cx="50" cy="50" r="47" strokeOpacity=".5" />
        {progress !== undefined && <circle cx="50" cy="50" r="47" strokeWidth="2.4" strokeDasharray={`${progress * C} ${C}`} transform="rotate(-90 50 50)" />}
        <g style={spin ? { transformOrigin: '50px 50px', animation: 'spin 90s linear infinite' } : undefined}>
          <circle cx="50" cy="50" r="41" />
          {Array.from({ length: 48 }, (_, i) => (
            <line key={i} x1="50" y1="9" x2="50" y2={i % 4 === 0 ? 13.5 : 11.5} transform={`rotate(${i * 7.5} 50 50)`} strokeOpacity=".8" />
          ))}
          <circle cx="50" cy="50" r="35" strokeOpacity=".6" />
        </g>
        <g transform={`rotate(${parts.off} 50 50)`}>
          {Array.from({ length: parts.spokes }, (_, i) => (
            <g key={i} transform={`rotate(${(360 / parts.spokes) * i} 50 50)`}>
              <line x1="50" y1={50 - parts.inner} x2="50" y2="17" />
              <circle cx="50" cy="15" r="2" />
              {parts.crescents && <path d={`M47 ${50 - parts.inner - 6} a4 4 0 1 0 6 0 a3 3 0 1 1 -6 0`} fill="currentColor" stroke="none" />}
            </g>
          ))}
        </g>
        <circle cx="50" cy="50" r={parts.inner} />
        {parts.tri && <path d={`M50 ${50 - parts.inner + 3} L${50 + parts.inner * 0.8} ${50 + parts.inner * 0.5} L${50 - parts.inner * 0.8} ${50 + parts.inner * 0.5} Z`} />}
        <path d="M40 50 Q50 42 60 50 Q50 58 40 50 Z" />
        <circle cx="50" cy="50" r="2.6" fill="currentColor" />
        {Array.from({ length: parts.dots }, (_, i) => (
          <circle key={i} cx={50 + 30 * Math.cos((i / parts.dots) * Math.PI * 2)} cy={50 + 30 * Math.sin((i / parts.dots) * Math.PI * 2)} r=".9" fill="currentColor" stroke="none" />
        ))}
      </g>
      <defs><style>{`@keyframes spin{to{transform:rotate(360deg)}}#${id}{}`}</style></defs>
    </svg>
  );
}

/* ───────── RuneRing: rotating ring of glyph-like marks around content ───────── */
export function RuneRing({ size = 280, children, speed = 120 }: { size?: number; children?: ReactNode; speed?: number }) {
  const marks = useMemo(() => {
    const out: string[] = [];
    let h = 7;
    for (let i = 0; i < 40; i++) {
      h = (h * 9301 + 49297) % 233280;
      const k = h % 6;
      out.push(['M0 -3 V3', 'M-2 -3 L2 3 M2 -3 L-2 3', 'M-2 3 L0 -3 L2 3', 'M0 -3 V3 M-2 0 H2', 'M-2 -3 H2 V3', 'M0 0 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0'][k]);
    }
    return out;
  }, []);
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg viewBox="0 0 200 200" style={{ position: 'absolute', inset: 0, color: 'var(--gold)', overflow: 'visible' }} aria-hidden>
        <g fill="none" stroke="currentColor" strokeWidth=".9">
          <circle cx="100" cy="100" r="97" />
          <circle cx="100" cy="100" r="85" />
          <g style={{ transformOrigin: '100px 100px', animation: `spin ${speed}s linear infinite` }}>
            {marks.map((d, i) => (
              <path key={i} d={d} transform={`rotate(${i * 9} 100 100) translate(100 9)`} />
            ))}
          </g>
          {[0, 90, 180, 270].map((a) => (
            <g key={a} transform={`rotate(${a} 100 100)`}>
              <circle cx="100" cy="1" r="3" fill="var(--ink)" />
              <path d="M96 -6 a5 5 0 1 0 8 0 a4 4 0 1 1 -8 0" fill="currentColor" stroke="none" transform="translate(0 0)" />
            </g>
          ))}
        </g>
      </svg>
      <div style={{ position: 'absolute', inset: '15%', display: 'grid', placeItems: 'center' }}>{children}</div>
    </div>
  );
}

/* ───────── Seal: wax-seal badge for toasts ───────── */
export function Seal({ tone = 'gold', size = 28, glyph }: { tone?: 'gold' | 'ember' | 'verdigris' | 'arcane'; size?: number; glyph?: ReactNode }) {
  const c = `var(--${tone})`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden style={{ flex: 'none' }}>
      <path d="M16 1 l3 3 4-1 1 4 4 1-1 4 3 3-3 3 1 4-4 1-1 4-4-1-3 3-3-3-4 1-1-4-4-1 1-4-3-3 3-3-1-4 4-1 1-4 4 1z" fill={c} />
      <circle cx="16" cy="16" r="8.5" fill="none" stroke="var(--ink)" strokeOpacity=".45" />
      <g transform="translate(16 16)" fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeLinecap="round">{glyph ?? <path d="M-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 M0 -6 v2 M0 4 v2" />}</g>
    </svg>
  );
}

/* ───────── Starfield: faint stars + slow nebula glow ───────── */
export function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const stars: { x: number; y: number; r: number; p: number }[] = [];
    const resize = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = innerWidth * dpr;
      cv.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars.length = 0;
      const n = Math.floor((innerWidth * innerHeight) / 2600);
      for (let i = 0; i < n; i++) stars.push({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: Math.random() * 1.1 + 0.2, p: Math.random() * Math.PI * 2 });
    };
    resize();
    addEventListener('resize', resize);
    const draw = (t: number) => {
      const w = innerWidth;
      const h = innerHeight;
      ctx.fillStyle = '#070B16';
      ctx.fillRect(0, 0, w, h);
      const g1 = ctx.createRadialGradient(w * 0.08, h * (0.35 + 0.05 * Math.sin(t / 9000)), 0, w * 0.08, h * 0.35, Math.max(w, h) * 0.55);
      g1.addColorStop(0, 'rgba(56, 96, 200, 0.16)');
      g1.addColorStop(1, 'rgba(7, 11, 22, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);
      const g2 = ctx.createRadialGradient(w * 0.95, h * 0.85, 0, w * 0.95, h * 0.85, Math.max(w, h) * 0.5);
      g2.addColorStop(0, 'rgba(76, 123, 224, 0.12)');
      g2.addColorStop(1, 'rgba(7, 11, 22, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
      for (const s of stars) {
        const a = 0.35 + 0.35 * Math.sin(s.p + t / 1600);
        ctx.fillStyle = `rgba(237, 227, 207, ${a})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduce && !document.hidden) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const vis = () => { if (!document.hidden && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); } };
    document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); document.removeEventListener('visibilitychange', vis); };
  }, []);
  return <canvas ref={ref} className="starfield" aria-hidden />;
}

/* ───────── D20 in gold line art ───────── */
export function D20({ size = 160, face, rolling, tone = 'gold' }: { size?: number; face?: number | string; rolling?: boolean; tone?: 'gold' | 'ember' | 'verdigris' | 'arcane' }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} style={{ color: `var(--${tone})`, overflow: 'visible' }} className={rolling ? 'd20-roll' : 'd20-land'} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
        <path d="M50 3 L91 27 L91 73 L50 97 L9 73 L9 27 Z" fill="rgba(14,22,48,.9)" />
        <path d="M50 3 L28 38 L72 38 Z M28 38 L50 78 L72 38 M50 78 L9 73 M50 78 L91 73 M50 78 L50 97 M28 38 L9 27 M28 38 L9 73 M72 38 L91 27 M72 38 L91 73" strokeOpacity=".75" />
        <path d="M50 3 L9 27 M50 3 L91 27" />
      </g>
      {face !== undefined && (
        <text x="50" y="62" textAnchor="middle" fontFamily="Cinzel, serif" fontSize={String(face).length > 1 ? 20 : 24} fontWeight="600" fill="var(--parchment)">
          {face}
        </text>
      )}
    </svg>
  );
}

/* ───────── UI icons (line glyphs) ───────── */
const ICONS: Record<string, string> = {
  story: 'M4 6 Q12 3 16 7 Q20 3 28 6 V26 Q20 23 16 27 Q12 23 4 26 Z M16 7 V27',
  hero: 'M16 4 L26 9 V17 Q26 24 16 28 Q6 24 6 17 V9 Z M12 15 h8 M16 11 v10',
  party: 'M10 12 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M22 12 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M3 26 Q10 17 17 26 M15 26 Q22 17 29 26',
  map: 'M16 3 a13 13 0 1 0 0.01 0 Z M16 8 a8 8 0 1 0 0.01 0 Z M16 3 V8 M16 24 V29 M3 16 H8 M24 16 H29 M16 14 a2 2 0 1 0 0.01 0 Z',
  journal: 'M7 4 H25 V28 H7 Z M11 4 V28 M14 12 Q19 7 24 12 Q19 17 14 12 Z M14 20 H22',
  send: 'M5 16 L27 6 L21 27 L15 18 Z M15 18 L27 6',
  crown: 'M5 24 L7 10 L12 16 L16 7 L20 16 L25 10 L27 24 Z M5 28 H27',
  xcard: 'M6 6 H26 V26 H6 Z M10 10 L22 22 M22 10 L10 22',
  close: 'M8 8 L24 24 M24 8 L8 24',
  back: 'M20 6 L10 16 L20 26',
  lang: 'M16 3 a13 13 0 1 0 0.01 0 Z M3 16 H29 M16 3 Q8 16 16 29 Q24 16 16 3',
  eye: 'M3 16 Q16 4 29 16 Q16 28 3 16 Z M16 12 a4 4 0 1 0 0.01 0 Z',
  sword: 'M24 4 L28 4 L28 8 L12 24 L8 20 Z M6 18 L14 26 M4 28 L8 24',
  spark: 'M16 3 L18 14 L29 16 L18 18 L16 29 L14 18 L3 16 L14 14 Z',
  bag: 'M8 12 H24 L26 28 H6 Z M12 12 V9 a4 4 0 0 1 8 0 V12',
  shield: 'M16 4 L26 8 V16 Q26 24 16 28 Q6 24 6 16 V8 Z',
  quill: 'M26 4 Q12 6 8 24 L6 28 M8 24 Q18 22 26 4 M12 18 L18 16',
  moon: 'M20 4 a12 12 0 1 0 8 20 a10 10 0 1 1 -8 -20 Z',
  copy: 'M10 10 H26 V28 H10 Z M6 4 H22 V8 M6 4 V22 H10',
  share: 'M24 6 a3 3 0 1 0 0.01 0 Z M8 16 a3 3 0 1 0 0.01 0 Z M24 26 a3 3 0 1 0 0.01 0 Z M10.5 14.5 L21.5 8 M10.5 17.5 L21.5 24',
  pause: 'M11 7 V25 M21 7 V25',
  play: 'M10 6 L26 16 L10 26 Z',
  sound: 'M5 12 H10 L17 6 V26 L10 20 H5 Z M21 11 Q25 16 21 21 M24 8 Q31 16 24 24',
  mute: 'M5 12 H10 L17 6 V26 L10 20 H5 Z M22 12 L29 20 M29 12 L22 20',
  mic: 'M16 4 a4 4 0 0 1 4 4 V16 a4 4 0 0 1 -8 0 V8 a4 4 0 0 1 4 -4 Z M8 15 a8 8 0 0 0 16 0 M16 23 V28',
  rest: 'M6 22 Q16 10 26 22 M10 22 V26 M22 22 V26 M4 26 H28 M18 6 a4 4 0 1 0 4 4',
  info: 'M16 3 a13 13 0 1 0 0.01 0 Z M16 14 V23 M16 9 V10',
};
export function Icon({ name, size = 24, style, className }: { name: keyof typeof ICONS | string; size?: number; style?: CSSProperties; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} style={style} className={className} aria-hidden>
      <path d={ICONS[name] ?? ICONS.spark} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ───────── Threat eyes (0–3) ───────── */
export function ThreatEyes({ n, size = 18 }: { n: number; size?: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: 3 }} aria-label={`threat ${n}`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} width={size} height={size * 0.6} viewBox="0 0 30 18" style={{ color: i < n ? 'var(--ember)' : 'var(--gold-dim)', opacity: i < n ? 1 : 0.4 }}>
          <path d="M1 9 Q15 -3 29 9 Q15 21 1 9 Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
          {i < n && <circle cx="15" cy="9" r="3.5" fill="currentColor" />}
        </svg>
      ))}
    </span>
  );
}

/* ───────── Pips (ability uses) ───────── */
export function Pips({ n, max, color = 'var(--arcane)' }: { n: number; max: number; color?: string }) {
  return (
    <span style={{ display: 'inline-flex', gap: 3 }}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} style={{ width: 8, height: 8, transform: 'rotate(45deg)', border: `1px solid ${color}`, background: i < n ? color : 'transparent' }} />
      ))}
    </span>
  );
}
