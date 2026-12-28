import { useState } from 'react';
import { saveServer, serverUrl, tidyServer } from '../lib/server.js';

/** Endereço do PC onde a API roda. Só aparece no app do celular. */
export default function ServerField() {
  const [text, setText] = useState(serverUrl);
  const [bad, setBad] = useState(false);
  const save = (e) => {
    e.preventDefault();
    const url = tidyServer(text);
    if (!url) { setBad(true); return; }
    saveServer(url); location.reload();
  };
  return (
    <form className="field" onSubmit={save}>
      <label htmlFor="server">Endereço do PC</label>
      <input id="server" inputMode="url" autoComplete="off" placeholder="192.168.0.10" value={text} aria-invalid={bad} onChange={(e) => { setText(e.target.value); setBad(false); }} />
      {bad && <p className="note note--error" role="alert">Digite o endereço do PC na rede, como 192.168.0.10. Fora de casa, só https.</p>}
      <p className="fine">O celular e o PC precisam estar na mesma rede Wi-Fi.</p>
      <button type="submit" className="btn btn--soft">Conectar</button>
    </form>
  );
}
