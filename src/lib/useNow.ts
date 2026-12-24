import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Hora atual, atualizada a cada segundo e ao voltar para o app. O horário precisa vir do estado:
 * com o React Compiler, um `Date.now()` lido no render fica em cache e o contador congela.
 */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const x = setInterval(tick, 1000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') tick();
    });
    return () => {
      clearInterval(x);
      sub.remove();
    };
  }, []);
  return now;
}
