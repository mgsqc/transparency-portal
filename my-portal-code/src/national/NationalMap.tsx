/**
 * The Philippines, region by region, shaded by each region's House-approved
 * 2027 total. Hover a region to see it in the side panel; click it to zoom in
 * and see its cities. Hover a city for its figures; click it to open its pages.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { php } from '../lib/format';
import { cityFullName, type NationalCity, type NationalData, type NationalRegion } from './data';
import { breaksOf, shadeOf } from './scale';


type Box = [number, number, number, number];

/** A box padded and widened to the frame's shape, so it fills the map without distortion. */
function fitBox(box: Box, aspect: number, pad: number): Box {
  let [x0, y0, x1, y1] = box;
  const w = x1 - x0, h = y1 - y0;
  const p = Math.max(w, h) * pad;
  x0 -= p; y0 -= p; x1 += p; y1 += p;
  const W = x1 - x0, H = y1 - y0;
  if (W / H < aspect) { const d = (H * aspect - W) / 2; x0 -= d; x1 += d; }
  else { const d = (W / aspect - H) / 2; y0 -= d; y1 += d; }
  return [x0, y0, x1, y1];
}

/**
 * Clicks, not hovers, choose what the side panel shows, so the map works the
 * same with a mouse and a finger. Hovering only highlights and names a shape.
 */
export default function NationalMap({ data, selected, city, onSelect, onCity }: {
  data: NationalData;
  /** The region picked (zoomed to), or ''. */
  selected: string;
  /** The city picked, or ''. */
  city: string;
  onSelect: (regionKey: string) => void;
  onCity: (slug: string) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const height = Math.round(Math.min(820, Math.max(440, width * 1.25)));
  const aspect = (width || 600) / height;

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.clientWidth));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const t = setTimeout(measure, 0);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); clearTimeout(t); window.removeEventListener('resize', measure); };
  }, []);

  const all = useMemo<Box>(() => {
    const b = data.regions.map((r) => r.box);
    return [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))];
  }, [data.regions]);
  const region = data.regions.find((r) => r.key === selected) ?? null;
  const target = useMemo(() => fitBox(region ? region.box : all, aspect, region ? 0.12 : 0.02), [region, all, aspect]);

  // Glide between views; jump when the reader prefers less motion.
  const [vb, setVb] = useState<Box>(target);
  const [resetKey, setResetKey] = useState(0);
  const from = useRef<Box>(target);
  useEffect(() => {
    const start = from.current;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // A background tab runs no animation frames: go straight there.
    const jump = setTimeout(() => { from.current = target; setVb(target); }, 600);
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - t0) / 450);
      const e = 1 - Math.pow(1 - t, 3);
      const next = start.map((s, i) => s + (target[i] - s) * e) as Box;
      from.current = next;
      setVb(next);
      if (t < 1) raf = requestAnimationFrame(step);
      else clearTimeout(jump);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); clearTimeout(jump); };
  }, [target, resetKey]);

  // ---- Zoom and pan by hand ------------------------------------------------
  const fullW = all[2] - all[0];
  /** Scale the view by `f` (below 1 zooms in) around a point given as fractions of the frame. */
  const zoomed = (box: Box, f: number, fx = 0.5, fy = 0.5): Box => {
    const w = box[2] - box[0], h = box[3] - box[1];
    const nf = Math.min(Math.max(f, 14 / w), (fullW * 1.1) / w);
    const px = box[0] + w * fx, py = box[1] + h * fy;
    return clampBox([px - (px - box[0]) * nf, py - (py - box[1]) * nf, px + (box[2] - px) * nf, py + (box[3] - py) * nf]);
  };
  /** Keep some of the country in view. */
  const clampBox = (b: Box): Box => {
    const w = b[2] - b[0], h = b[3] - b[1];
    const dx = Math.max(0, all[0] - w * 0.5 - b[0]) - Math.max(0, b[2] - (all[2] + w * 0.5));
    const dy = Math.max(0, all[1] - h * 0.5 - b[1]) - Math.max(0, b[3] - (all[3] + h * 0.5));
    return [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy];
  };
  const show = (b: Box) => { from.current = b; setVb(b); };
  const byHand = vb[2] - vb[0] < (target[2] - target[0]) * 0.97 || Math.abs(vb[0] - target[0]) > 1 || Math.abs(vb[1] - target[1]) > 1;
  // Once zoomed in, one finger moves the map; before that it scrolls the page as usual.
  const grab = !!region || byHand;

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; d: number; box: Box; moved: boolean } | null>(null);
  const moved = useRef(false);
  const at = (e: { clientX: number; clientY: number }) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };
  const centre = () => {
    const ps = [...pointers.current.values()];
    const x = ps.reduce((a, p) => a + p.x, 0) / ps.length, y = ps.reduce((a, p) => a + p.y, 0) / ps.length;
    const d = ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
    return { x, y, d };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    moved.current = false;
    if ((e.target as Element).closest('.nctrl, .nback')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, at(e));
    if (e.pointerType === 'touch' && !grab && pointers.current.size < 2) return;
    const c = centre();
    gesture.current = { x: c.x, y: c.y, d: c.d, box: vb, moved: false };
    moved.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = at(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g) return;
    const c = centre();
    if (c.d && !g.d) { gesture.current = { ...g, x: c.x, y: c.y, d: c.d, box: vb }; return; } // a second finger joined
    const dx = c.x - g.x, dy = c.y - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 5 && !(g.d && Math.abs(c.d / g.d - 1) > 0.04)) return;
    if (!g.moved && e.pointerType === 'mouse') {
      try { frame.current?.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    }
    g.moved = true;
    moved.current = true;
    const u = (g.box[2] - g.box[0]) / p.w; // map units per pixel at the gesture's start
    let next: Box = [g.box[0] - dx * u, g.box[1] - dy * u, g.box[2] - dx * u, g.box[3] - dy * u];
    if (g.d && c.d) next = zoomed(next, g.d / c.d, c.x / p.w, c.y / p.h);
    show(clampBox(next));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else { const c = centre(); gesture.current = { x: c.x, y: c.y, d: c.d, box: vb, moved: true }; }
  };

  // Ctrl/⌘ + scroll, and a trackpad pinch (sent the same way), zoom. Plain scrolling scrolls the page.
  const latest = useRef({ vb, zoomed });
  useEffect(() => { latest.current = { vb, zoomed }; });
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { vb: b, zoomed: z } = latest.current;
      const next = z(b, Math.exp(e.deltaY * 0.004), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      from.current = next;
      setVb(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const breaks = useMemo(() => breaksOf(data.regions.map((r) => r.totals.house)), [data.regions]);
  const k = (vb[2] - vb[0]) / (width || 600); // map units per screen pixel

  // Cities are drawn for the region picked, or for whatever is in view once zoomed in by hand.
  const close = vb[2] - vb[0] < fullW * 0.5;
  const inView = (c: NationalCity) => c.x > vb[0] && c.x < vb[2] && c.y > vb[1] && c.y < vb[3];
  const cities = region ? data.cities.filter((c) => c.region === region.key) : close ? data.cities.filter(inView) : [];
  const maxCity = Math.max(1, ...cities.map((c) => c.totals.house));
  const visible = cities.filter(inView);
  const labelled = new Set([...visible].sort((a, b) => b.totals.house - a.totals.house).slice(0, Math.max(8, Math.min(17, Math.round((width || 600) / 40)))).map((c) => c.slug));

  // A name chip that follows the pointer.
  const [chip, setChip] = useState<{ x: number; y: number; flip: boolean; text: string } | null>(null);
  const track = (e: React.PointerEvent, text: string) => {
    const r = frame.current?.getBoundingClientRect();
    if (r) setChip({ x: e.clientX - r.left, y: e.clientY - r.top, flip: e.clientX - r.left > r.width * 0.6, text });
  };
  const regionLabel = (r: NationalRegion) => `${r.name}: ${php(r.totals.house)} for ${r.totals.inHouse.toLocaleString('en-US')} projects`;

  return (
    <div
      className={`nmap${grab ? ' grab' : ''}`}
      ref={frame}
      style={{ height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setChip(null)}
      // A drag is not a click on whatever it ended over.
      onClickCapture={(e) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; } }}
    >
      <svg viewBox={`${vb[0]} ${vb[1]} ${vb[2] - vb[0]} ${vb[3] - vb[1]}`} width="100%" height={height} role="group" aria-label="Map of the Philippines by region">
        {data.regions.map((r) => {
          const dim = region && region.key !== r.key;
          return (
            <path
              key={r.key}
              d={r.path}
              className={`nreg${region?.key === r.key ? ' sel' : ''}${dim ? ' dim' : ''}`}
              fill={shadeOf(r.totals.house, breaks)}
              strokeWidth={(region?.key === r.key ? 1.6 : 0.8) * k}
              tabIndex={0}
              role="button"
              aria-label={regionLabel(r)}
              aria-pressed={region?.key === r.key}
              onPointerMove={(e) => track(e, r.name)}
              onPointerLeave={() => setChip(null)}
              onClick={() => (region?.key !== r.key ? onSelect(r.key) : city && onCity(''))}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(r.key); } }}
            />
          );
        })}

        {/* Every city, faintly, on the whole-country view. */}
        {!cities.length && data.cities.map((c) => (
          <circle key={c.slug} cx={c.x} cy={c.y} r={1.6 * k} className="ncity-faint" />
        ))}

        {cities.map((c) => {
          const on = city === c.slug;
          const r = (4 + 14 * Math.sqrt(c.totals.house / maxCity)) * k;
          return (
            <g key={c.slug}>
              <circle
                cx={c.x}
                cy={c.y}
                r={r}
                className={`ncity${on ? ' hover' : ''}${c.totals.rows ? '' : ' none'}`}
                strokeWidth={1.5 * k}
                tabIndex={0}
                role="button"
                aria-label={`${cityFullName(c)}: ${php(c.totals.house)}. Show it in the panel`}
                aria-pressed={on}
                onPointerMove={(e) => track(e, cityFullName(c))}
                onPointerLeave={() => setChip(null)}
                onClick={(e) => { e.stopPropagation(); onCity(c.slug); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCity(c.slug); } }}
              />
              {labelled.has(c.slug) && (
                <text x={c.x + r + 3 * k} y={c.y + 4 * k} fontSize={12 * k} strokeWidth={3 * k} className={`nlabel${on ? ' hover' : ''}`}>
                  {c.name}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {(region || byHand) && (
        <button type="button" className="nback" onClick={() => { onCity(''); if (region) onSelect(''); else setResetKey((n) => n + 1); }}>← Whole country</button>
      )}
      <div className="nctrl" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom in" onClick={() => show(zoomed(vb, 1 / 1.7))}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => show(zoomed(vb, 1.7))}>−</button>
        {byHand && <button type="button" aria-label="Back to the starting view" title="Back to the starting view" onClick={() => setResetKey((n) => n + 1)}>⟲</button>}
      </div>
      {!byHand && !region && <p className="nhint">Tap a region to see it and its cities. Pinch, or use + and −, to zoom anywhere.</p>}
      {chip && <div className={`nchip${chip.flip ? ' flip' : ''}`} style={{ left: chip.x, top: chip.y }}>{chip.text}</div>}
    </div>
  );
}
