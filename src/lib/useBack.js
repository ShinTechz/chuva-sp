import { useEffect, useRef } from 'react';

/** O Voltar do celular fecha o que está aberto, uma camada por vez, em vez de sair do app. `on`: há algo para fechar. */
export function useBack(on, close) {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!on) return;
    window.history.pushState({}, '');
    // repõe a entrada gasta: se ainda sobrar uma camada, o próximo Voltar fecha ela
    const back = () => { window.history.pushState({}, ''); latest.current(); };
    window.addEventListener('popstate', back);
    return () => { window.removeEventListener('popstate', back); window.history.back(); };
  }, [on]);
}
