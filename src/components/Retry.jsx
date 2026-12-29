import { useState } from 'react';
import { clock } from '../lib/format.js';

/** "Tentar de novo" que mostra que está tentando e, se nada mudou, diz a hora em que tentou. `onRetry` devolve uma promessa. */
export default function Retry({ onRetry }) {
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(null);
  const run = async () => {
    if (busy) return;
    setBusy(true); setTried(null);
    // meio segundo no mínimo: uma falha imediata parecia um botão morto
    try { await Promise.all([onRetry(), new Promise((r) => setTimeout(r, 600))]); } finally { setBusy(false); setTried(Date.now()); }
  };
  return (
    <div className="retry">
      <button type="button" className="btn btn--soft" aria-busy={busy} onClick={run}>{busy ? 'Tentando…' : 'Tentar de novo'}</button>
      <span role="status">{busy ? '' : tried && `Tentei às ${clock(tried)} e ainda não respondeu.`}</span>
    </div>
  );
}
