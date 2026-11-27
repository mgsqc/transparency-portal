import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Tip {
  x: number;
  y: number;
  flip: boolean;
  below: boolean;
  body: ReactNode;
  /** Stays up after a tap, until the reader taps elsewhere or scrolls. */
  pinned?: boolean;
  action?: () => void;
  actionLabel?: string;
}

/**
 * Tooltips for charts and maps that work with a mouse, a keyboard and a finger.
 *
 * - Mouse or pen: the tooltip follows the pointer; a click does the item's action.
 * - Keyboard: focusing an item shows its tooltip; Enter does the action.
 * - Touch: the first tap shows the tooltip and keeps it up, with a button for
 *   the action; tapping the button or the same item again does it. Tapping
 *   anywhere else, or scrolling, closes it.
 */
export function useTip<E extends HTMLElement = HTMLDivElement>() {
  const box = useRef<E>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const pinnedEl = useRef<Element | null>(null);
  const pointer = useRef('mouse');
  const [tip, setTip] = useState<Tip | null>(null);

  const place = (x: number, y: number, w: number, body: ReactNode, extra: Partial<Tip> = {}) =>
    setTip({ x, y, flip: x > w / 2, below: y < 120, body, ...extra });
  const at = (e: { clientX: number; clientY: number }, body: ReactNode) => {
    const r = box.current?.getBoundingClientRect();
    if (r) place(e.clientX - r.left, e.clientY - r.top, r.width, body);
  };
  const near = (el: Element, body: ReactNode, extra: Partial<Tip> = {}) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const b = el.getBoundingClientRect();
    place(Math.max(8, Math.min(r.width - 8, b.left - r.left + Math.min(b.width, 240) / 2)), b.top - r.top, r.width, body, extra);
  };
  const close = () => { pinnedEl.current = null; setTip(null); };

  // A pinned tooltip closes on a tap elsewhere, or when the page scrolls.
  const pinned = !!tip?.pinned;
  useEffect(() => {
    if (!pinned) return;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (layerRef.current?.contains(t) || pinnedEl.current?.contains(t)) return;
      pinnedEl.current = null;
      setTip(null);
    };
    const scrolled = () => { pinnedEl.current = null; setTip(null); };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', scrolled);
    };
  }, [pinned]);

  /**
   * Props for one interactive mark: its tooltip, and what clicking it does.
   * Pass the action here rather than as the element's own onClick.
   */
  const bind = (body: ReactNode, action?: () => void, actionLabel?: string) => ({
    onPointerDown: (e: React.PointerEvent) => { pointer.current = e.pointerType; },
    onPointerMove: (e: React.PointerEvent) => { if (e.pointerType !== 'touch' && !tip?.pinned) at(e, body); },
    onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType !== 'touch') setTip((t) => (t?.pinned ? t : null)); },
    onFocus: (e: React.FocusEvent<Element>) => { if (pointer.current !== 'touch') near(e.currentTarget, body); },
    onBlur: () => setTip((t) => (t?.pinned ? t : null)),
    onKeyDown: () => { pointer.current = 'keyboard'; },
    onClick: (e: React.MouseEvent<Element>) => {
      if (pointer.current === 'touch') {
        if (tip?.pinned && pinnedEl.current === e.currentTarget) {
          close();
          action?.();
          return;
        }
        pinnedEl.current = e.currentTarget;
        near(e.currentTarget, body, { pinned: true, action, actionLabel });
        return;
      }
      action?.();
    },
  });

  const layer = tip && (
    <div
      ref={layerRef}
      className={`ctip${tip.pinned ? ' pinned' : ''}`}
      role={tip.pinned ? 'dialog' : 'status'}
      style={{
        left: tip.x,
        top: tip.y,
        transform: `translate(${tip.flip ? 'calc(-100% + 8px)' : '-8px'}, ${tip.below ? '18px' : 'calc(-100% - 12px)'})`,
      }}
    >
      {tip.body}
      {tip.pinned && (
        <span className="ctip-actions">
          {tip.action && (
            <button type="button" className="ctip-go" onClick={() => { const a = tip.action; close(); a?.(); }}>
              {tip.actionLabel ?? 'Open'}
            </button>
          )}
          <button type="button" className="ctip-close" aria-label="Close" onClick={close}>Close</button>
        </span>
      )}
    </div>
  );
  return { box, bind, layer };
}
