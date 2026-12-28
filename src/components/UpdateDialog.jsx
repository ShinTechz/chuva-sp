import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Device, native, serverUrl } from '../lib/server.js';

/** Ao abrir o app Android, oferece a versão nova. O Android sempre pede que a pessoa confirme a instalação. */
export default function UpdateDialog() {
  const ref = useRef(null);
  const [release, setRelease] = useState(null);
  const [percent, setPercent] = useState(null); // null = parado
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!native) return;
    let checked = 0;
    const check = async () => {
      if (document.hidden || Date.now() - checked < 3600_000) return;
      checked = Date.now();
      try {
        const [{ version }, { release: r }] = await Promise.all([Device.info(), api('/api/app', { timeoutMs: 90_000 })]);
        if (r?.code > version) setRelease(r);
      } catch { checked = 0; /* sem rede: tenta na próxima vez que abrir */ }
    };
    check();
    document.addEventListener('visibilitychange', check);
    const l = Device.addListener('progress', (p) => setPercent(p.percent));
    return () => { document.removeEventListener('visibilitychange', check); l.then((x) => x.remove()); };
  }, []);
  useEffect(() => { if (release) ref.current?.showModal(); }, [release]);
  if (!release) return null;
  const update = async () => {
    setErr(''); setPercent(0);
    try { await Device.update({ url: `${serverUrl()}/chuva-sp.apk` }); } catch (e) { setErr(e.message); } finally { setPercent(null); }
  };
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="up-title" onClose={() => setRelease(null)}>
      <div className="dialog__form">
        <h2 id="up-title" className="dialog__title">Tem versão nova do Chuva SP</h2>
        <p className="dialog__lead">{release.notes}</p>
        {err && <p className="note note--error" role="alert">{err}</p>}
        <button type="button" className="btn btn--primary btn--block" disabled={percent !== null} onClick={update}>{percent === null ? `Atualizar agora (${Math.ceil(release.size / 1e6)} MB)` : `Baixando… ${percent}%`}</button>
        <button type="button" className="btn btn--soft btn--block" onClick={() => ref.current.close()}>Depois</button>
        <p className="fine">Depois de baixar, o Android pede para você confirmar a instalação. Na primeira vez, também pede para permitir apps desta fonte.</p>
      </div>
    </dialog>
  );
}
