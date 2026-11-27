/**
 * Maps, with no map library: OpenStreetMap tiles under an SVG of dots.
 *
 * - ProjectMap: every project with a location, sized by the House-approved
 *   amount and coloured by what the House did. Hover or focus a dot for its
 *   amounts; click it (or press Enter) to open the project.
 * - LocationMap: one project's location.
 *
 * Both pan and zoom: drag to move; zoom with the buttons, a double-click,
 * a trackpad pinch, a two-finger pinch on a phone, or Ctrl/⌘ + scroll. Plain
 * scrolling still scrolls the page, so the map never traps a reader.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BridgeGroup } from '../api/types';
import { useNavigate } from 'react-router-dom';
import { php, phpFull } from '../lib/format';
import type { ScopedProject } from '../lib/scope';
import { useTip } from '../lib/use-tip';
import { usePortal } from '../lib/portal-context';
import { cleanTitle, GROUP_COLOR, kindLabel, kindOf } from '../lib/words';

const TILE = 256;
const MIN_Z = 11;
const MAX_Z = 18;
/** How far past the city's edge a dot may be and still be drawn. */
const SLACK = 0.006;

/** Web Mercator, 0..1 across the world. */
const mu = (lon: number) => (lon + 180) / 360;
const mv = (lat: number) => {
  const r = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
};

/** Coordinates as the documents give them; some titles swap them, so swap back what is clearly swapped. */
function coords(p: { lat: number | null; lon: number | null }): [number, number] | null {
  let { lat, lon } = p;
  if (lat == null || lon == null) return null;
  if (Math.abs(lat) > 90 && Math.abs(lon) <= 90) [lat, lon] = [lon, lat];
  return [lat, lon];
}

interface Bounds { s: number; n: number; w: number; e: number }
interface View { u: number; v: number; z: number }
export interface MapPoint {
  key: string;
  lat: number;
  lon: number;
  /** Radius in screen pixels. */
  r: number;
  fill: string;
  stroke: string;
  label: string;
  tip?: ReactNode;
  onOpen?: () => void;
}

/** The closest zoom that fits the bounds, centred on them. */
function fit(b: Bounds, w: number, h: number, maxZ: number): View {
  const u0 = mu(b.w), u1 = mu(b.e), v0 = mv(b.n), v1 = mv(b.s);
  let z = maxZ;
  while (z > MIN_Z && ((u1 - u0) * TILE * 2 ** z > w * 0.92 || (v1 - v0) * TILE * 2 ** z > h * 0.92)) z--;
  return { u: (u0 + u1) / 2, v: (v0 + v1) / 2, z };
}

/** Zoom by one step, keeping the point under (px, py) where it is. */
function zoomAt(view: View, dz: number, px: number, py: number, w: number, h: number): View {
  const z = Math.min(MAX_Z, Math.max(MIN_Z, view.z + dz));
  if (z === view.z) return view;
  const k = 2 ** view.z * TILE;
  // The point under the cursor, in world units, stays under the cursor.
  const pu = view.u + (px - w / 2) / k;
  const pv = view.v + (py - h / 2) / k;
  const s = 2 ** (view.z - z);
  return { z, u: pu - (pu - view.u) * s, v: pv - (pv - view.v) * s };
}

function SlippyMap({ points, bounds, maxFitZoom = 16, label, children }: {
  points: MapPoint[];
  bounds: Bounds;
  maxFitZoom?: number;
  label: string;
  children?: ReactNode;
}) {
  const { box, bind, layer } = useTip();
  const [width, setWidth] = useState(0);
  const height = Math.round(Math.min(520, Math.max(260, width * 0.78)));
  const [userView, setView] = useState<View | null>(null);
  const view = userView ?? fit(bounds, width || 400, height, maxFitZoom);

  // Width follows the container.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.clientWidth));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // Measure once now too: a page in a background tab gets no resize callbacks until it is shown.
    const t = setTimeout(measure, 0);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, [box]);

  // The latest view and size, for the native wheel listener.
  const latest = useRef({ view, width, height });
  useEffect(() => {
    latest.current = { view, width, height };
  });

  // Ctrl/⌘ + scroll (and a trackpad pinch, which browsers send the same way) zooms; plain scroll scrolls the page.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) < 40) return;
      const dz = acc < 0 ? 1 : -1;
      acc = 0;
      const r = el.getBoundingClientRect();
      const { view: v, width: w, height: h } = latest.current;
      setView(zoomAt(v, dz, e.clientX - r.left, e.clientY - r.top, w, h));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [box]);

  // Dragging (mouse or pen, or two fingers) pans; two fingers apart or together zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean; pinch: number } | null>(null);
  const moved = useRef(false);
  const local = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pinchOf = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('.pmap-controls')) return;
    pointers.current.set(e.pointerId, local(e));
    const touch = e.pointerType === 'touch';
    // One finger scrolls the page, as on any page; two fingers move the map.
    if (touch && pointers.current.size < 2) return;
    const c = touch ? pinchOf()! : local(e);
    drag.current = { x: c.x, y: c.y, view, moved: false, pinch: touch ? pinchOf()!.d : 0 };
    moved.current = false;
    if (!touch) (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, local(e));
    const d = drag.current;
    if (!d) return;
    const touch = e.pointerType === 'touch';
    const pinch = touch ? pinchOf() : null;
    const c = pinch ?? local(e);
    const dx = c.x - d.x, dy = c.y - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4 && !(pinch && Math.abs(pinch.d / d.pinch - 1) > 0.2)) return;
    d.moved = true;
    moved.current = true;
    const k = 2 ** d.view.z * TILE;
    let next: View = { ...d.view, u: d.view.u - dx / k, v: d.view.v - dy / k };
    if (pinch && d.pinch) {
      const ratio = pinch.d / d.pinch;
      if (ratio > 1.45 || ratio < 0.69) {
        next = zoomAt(next, ratio > 1 ? 1 : -1, pinch.x, pinch.y, width, height);
        drag.current = { x: pinch.x, y: pinch.y, view: next, moved: true, pinch: pinch.d };
      }
    }
    setView(next);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < (e.pointerType === 'touch' ? 2 : 1)) drag.current = null;
  };

  const zoomBy = (dz: number) => setView(zoomAt(view, dz, width / 2, height / 2, width, height));
  /** A dot's tooltip and click: on a phone the first tap shows the figures, the button opens the project. */
  const tipFor = (pt: MapPoint) => (pt.tip ? bind(pt.tip, pt.onOpen, 'Open project') : { onClick: () => pt.onOpen?.() });
  const k = 2 ** view.z * TILE;
  const x0 = view.u * k - width / 2;
  const y0 = view.v * k - height / 2;
  const tiles: { x: number; y: number }[] = [];
  if (width) {
    const n = 2 ** view.z;
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + width) / TILE); tx++)
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + height) / TILE); ty++)
        if (ty >= 0 && ty < n) tiles.push({ x: tx, y: ty });
  }
  // Small dots get a little bigger as you zoom in, so they stay easy to tap.
  const grow = 1 + Math.max(0, view.z - fit(bounds, width || 400, height, maxFitZoom).z) * 0.15;

  return (
    <div
      className="pmap-frame"
      ref={box}
      style={{ height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        if ((e.target as Element).closest('.pmap-controls')) return;
        const r = box.current!.getBoundingClientRect();
        setView(zoomAt(view, e.shiftKey ? -1 : 1, e.clientX - r.left, e.clientY - r.top, width, height));
      }}
    >
      {tiles.map((t) => {
        const n = 2 ** view.z;
        const wrapped = ((t.x % n) + n) % n;
        return (
          <img
            key={`${view.z}-${t.x}-${t.y}`}
            className="pmap-tile"
            src={`https://tile.openstreetmap.org/${view.z}/${wrapped}/${t.y}.png`}
            alt=""
            draggable={false}
            style={{ left: t.x * TILE - x0, top: t.y * TILE - y0, width: TILE, height: TILE }}
          />
        );
      })}
      <svg width={width} height={height} role="img" aria-label={label}>
        {points.map((pt) => {
          const x = mu(pt.lon) * k - x0;
          const y = mv(pt.lat) * k - y0;
          if (x < -40 || y < -40 || x > width + 40 || y > height + 40) return null;
          const open = pt.onOpen;
          return (
            <circle
              key={pt.key}
              className={`pmap-dot${open ? '' : ' static'}`}
              cx={x}
              cy={y}
              r={pt.r * grow}
              fill={pt.fill}
              stroke={pt.stroke}
              strokeWidth={1.5}
              tabIndex={open ? 0 : undefined}
              role={open ? 'link' : undefined}
              aria-label={pt.label}
              {...tipFor(pt)}
              onClick={(ev) => { if (!moved.current) tipFor(pt).onClick(ev); }}
              onKeyDown={(ev) => { if (ev.key === 'Enter') open?.(); }}
            />
          );
        })}
        {children}
      </svg>
      <div className="pmap-controls">
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1)} disabled={view.z >= MAX_Z}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(-1)} disabled={view.z <= MIN_Z}>−</button>
        {userView ? (
          <button type="button" className="pmap-reset" aria-label="Show the whole area again" title="Show the whole area again" onClick={() => setView(null)}>⟲</button>
        ) : null}
      </div>
      {layer}
    </div>
  );
}

const HINT = 'Drag to move. Zoom with + and −, a double-click, or Ctrl/⌘ + scroll.';

export default function ProjectMap({ rows }: { rows: ScopedProject[] }) {
  const navigate = useNavigate();
  const { config } = usePortal();
  const city = useMemo((): Bounds => {
    const m = config.map;
    if (m) return { s: m.south, n: m.north, w: m.west, e: m.east };
    // No bounds configured: fit every dot.
    const pts = rows.flatMap((p) => {
      const c = coords(p);
      return c ? [c] : [];
    });
    return pts.length
      ? { s: Math.min(...pts.map((c) => c[0])), n: Math.max(...pts.map((c) => c[0])), w: Math.min(...pts.map((c) => c[1])), e: Math.max(...pts.map((c) => c[1])) }
      : { s: 14.55, n: 14.62, w: 121.0, e: 121.08 };
  }, [config.map, rows]);

  const { placed, outside } = useMemo(() => {
    const placed: { p: ScopedProject; lat: number; lon: number }[] = [];
    let outside = 0;
    for (const p of rows) {
      const c = coords(p);
      if (!c) continue;
      // A point well outside the city is a typo or another place; the map stays on the city.
      if (c[0] < city.s - SLACK || c[0] > city.n + SLACK || c[1] < city.w - SLACK || c[1] > city.e + SLACK) outside++;
      else placed.push({ p, lat: c[0], lon: c[1] });
    }
    return { placed, outside };
  }, [rows, city]);

  const max = Math.max(1, ...placed.map((d) => d.p.house_php ?? 0));
  const open = (p: ScopedProject) => navigate(`/projects/${p.dataset}/${encodeURIComponent(p.id)}`);
  // Big dots first, so small ones stay on top and clickable.
  const points: MapPoint[] = [...placed]
    .sort((a, b) => (b.p.house_php ?? 0) - (a.p.house_php ?? 0))
    .map(({ p, lat, lon }) => ({
      key: p.key,
      lat,
      lon,
      r: 5 + 13 * Math.sqrt((p.house_php ?? 0) / max),
      fill: 'var(--c-house)',
      stroke: 'var(--paper)',
      label: `${cleanTitle(p.title)}: ${php(p.house_php)}`,
      onOpen: () => open(p),
      tip: (
        <>
          <strong>{cleanTitle(p.title)}</strong>
          <span className="tip-row"><span>Amount</span><span>{phpFull(p.house_php)}</span></span>
          <span className="tip-row"><span>Type</span><span>{kindLabel(kindOf(p.title, p.dataset, p.program))}</span></span>
          <span className="tip-hint">Click to see the project</span>
        </>
      ),
    }));
  const missing = rows.length - placed.length - outside;

  return (
    <div className="pmap">
      <SlippyMap points={points} bounds={city} maxFitZoom={16} label={`Map of ${placed.length} projects`} />
      <p className="pmap-credit">
        {HINT}{' '}
        {placed.length ? <>Bigger dot, bigger amount. </> : <>None of these projects has a location in the budget documents. </>}
        {missing > 0 && placed.length > 0 && <>{missing} of {rows.length} have no location in the documents. </>}
        {outside > 0 && <>{outside} {outside === 1 ? 'has a location' : 'have locations'} outside the city in the documents, so {outside === 1 ? 'it is' : 'they are'} not shown. </>}
        Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors.
      </p>
    </div>
  );
}

/** One project's location, on a small map centred on it. */
export function LocationMap({ lat, lon, group, title }: { lat: number; lon: number; group: BridgeGroup; title: string }) {
  const c = coords({ lat, lon })!;
  const d = 0.0035;
  const osm = `https://www.openstreetmap.org/?mlat=${c[0]}&mlon=${c[1]}#map=17/${c[0]}/${c[1]}`;
  return (
    <div className="pmap">
      <SlippyMap
        points={[
          { key: 'halo', lat: c[0], lon: c[1], r: 24, fill: GROUP_COLOR[group], stroke: 'none', label: '' },
          { key: 'pin', lat: c[0], lon: c[1], r: 10, fill: GROUP_COLOR[group], stroke: 'var(--accent-deep)', label: `Where ${title} is` },
        ]}
        bounds={{ s: c[0] - d, n: c[0] + d, w: c[1] - d, e: c[1] + d }}
        maxFitZoom={16}
        label={`Map showing where ${title} is`}
      />
      <p className="pmap-credit">
        {HINT} <a href={osm} target="_blank" rel="noopener">Open a bigger map ↗</a> · Map ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors.
      </p>
    </div>
  );
}
