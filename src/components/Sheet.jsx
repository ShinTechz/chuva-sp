import { useEffect, useRef, useState } from 'react';

const SNAPS = ['peek', 'half', 'full'];

/**
 * Folha inferior arrastável no celular (3 alturas) e painel lateral no desktop.
 * A alça também funciona por teclado/clique (alterna entre as alturas).
 */
export default function Sheet({ snap, onSnap, header, children, label }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const justDragged = useRef(false);
  const [offset, setOffset] = useState(0);

  const heights = () => {
    const h = window.innerHeight;
    return { peek: Math.min(300, h * 0.42), half: h * 0.56, full: h * 0.9 };
  };

  const onDown = (e) => {
    if (window.matchMedia('(min-width: 900px)').matches) return;
    drag.current = { y: e.clientY, start: heights()[snap], moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!drag.current) return;
    const dy = e.clientY - drag.current.y;
    if (Math.abs(dy) > 4) drag.current.moved = true;
    setOffset(dy);
  };
  const onUp = () => {
    if (!drag.current) return;
    const target = drag.current.start - offset;
    const hs = heights();
    const best = SNAPS.reduce((a, b) => (Math.abs(hs[b] - target) < Math.abs(hs[a] - target) ? b : a));
    justDragged.current = drag.current.moved;
    if (drag.current.moved) onSnap(best);
    drag.current = null;
    setOffset(0);
  };
  const cycle = () => onSnap(SNAPS[(SNAPS.indexOf(snap) + 1) % SNAPS.length]);

  useEffect(() => { ref.current?.querySelector('.sheet__body')?.scrollTo({ top: 0 }); }, [header]);

  return (
    <section ref={ref} className={`sheet sheet--${snap} ${offset ? 'is-dragging' : ''}`} style={offset ? { '--drag': `${offset}px` } : undefined} aria-label={label}>
      <button
        type="button"
        className="sheet__handle"
        aria-label={snap === 'full' ? 'Recolher painel' : 'Expandir painel'}
        aria-expanded={snap !== 'peek'}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={() => { if (justDragged.current) { justDragged.current = false; return; } cycle(); }}
      >
        <span aria-hidden="true" />
      </button>
      <div className="sheet__body">{children}</div>
    </section>
  );
}
