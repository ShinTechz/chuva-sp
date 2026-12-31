import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { api } from '../lib/api.js';

const DOES = [
  ['locate', 'Leva você até lá', 'Rota passo a passo, com voz, de carro, de ônibus e metrô ou a pé.'],
  ['rain', 'Olha a chuva antes', 'Compara caminhos pela previsão e pelos lugares que alagam ou têm risco.'],
  ['clock', 'Acorda na hora certa', 'Se a chuva deixar a rota mais longa, o despertador toca antes.'],
];
const STEPS = [
  ['Toque em Baixar', 'O navegador pode avisar que o arquivo é um aplicativo. Confirme.'],
  ['Abra o arquivo', 'Ele fica nas notificações ou na pasta Downloads.'],
  ['Permita a instalação', 'Como o app não está na Play Store, o Android pede para liberar o navegador uma vez.'],
];

/** Página de download do app Android. */
export default function Download() {
  const [release, setRelease] = useState(null);
  const [started, setStarted] = useState(false);
  useEffect(() => { document.title = 'Baixar o Chuva SP para Android'; api('/api/app', { timeoutMs: 90_000 }).then((r) => setRelease(r.release), () => {}); }, []);
  const mobile = /Android/i.test(navigator.userAgent);
  return (
    <main className="dl">
      <div className="dl__in">
        <section className="dl__hero">
          <div className="dl__say">
            <p className="dl__brand"><img src="/favicon.svg" alt="" width="40" height="40" />Chuva SP</p>
            <h1>Saia de casa sabendo o que a chuva vai fazer</h1>
            <p className="dl__lead">O app para Android que mostra a rota, a chuva no caminho e a hora certa de acordar.</p>
            <a className="btn btn--primary dl__get" href="/chuva-sp.apk" download onClick={() => setStarted(true)}><Icon name={started ? 'check' : 'download'} size={24} />{started ? 'Baixando o app' : 'Baixar para Android'}</a>
            <p className="fine" role="status">{started ? 'Se não começar em alguns segundos, toque de novo.' : `Grátis, sem conta e sem anúncio. Android 8 ou mais novo${release ? `. Versão ${release.name}, ${Math.ceil(release.size / 1e6)} MB` : ''}.`}</p>
            {!mobile && <div className="dl__qr"><img src="/qr-baixar.svg" alt="Código QR para abrir esta página no celular" width="112" height="112" /><p><strong>Está no computador?</strong><br />Aponte a câmera do celular e abra esta página nele.</p></div>}
          </div>
          <div className="dl__phone"><img src="/app-rota.webp" alt="Tela do app com três rotas em Santos e os botões Seguir agora e Agendar viagem" width="540" height="1101" /></div>
        </section>

        <ul className="dl__does">
          {DOES.map(([icon, title, text]) => <li key={title}><Icon name={icon} size={32} /><h2>{title}</h2><p>{text}</p></li>)}
        </ul>

        <section className="dl__how" aria-labelledby="dl-how">
          <h2 id="dl-how">Como instalar</h2>
          <ol>{STEPS.map(([title, text]) => <li key={title}><strong>{title}</strong><span>{text}</span></li>)}</ol>
          <p className="fine">Depois disso, o próprio app avisa quando houver versão nova.</p>
        </section>

        <footer className="dl__foot">
          <p>Projeto de portfólio, com dados abertos. A previsão erra, e nem toda rua que alaga está registrada. Em emergência, ligue 199.</p>
          <a href="/">Usar no navegador</a>
        </footer>
      </div>
    </main>
  );
}
