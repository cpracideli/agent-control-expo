// Estado da resposta em andamento. A ponte é a fonte da verdade: GET /web/:id/messages e /chats trazem
// `running.started` (relógio do servidor) e `queued`; o SSE só acrescenta texto e ferramentas.
export type Live = {
  started: number;
  /** `started` veio do relógio do aparelho (evento sem horário) e deve dar lugar ao da ponte. */
  local?: boolean;
  texts: string[];
  tools: any[];
  delegations: any[];
  prompts: any[];
  provider?: string;
  bot?: string;
  phase?: string;
  model?: string;
  mcp?: any[];
};

export const newLive = (started: number, extra: Partial<Live> = {}): Live => ({
  started, texts: [], tools: [], delegations: [], prompts: [], phase: 'thinking', ...extra,
});

export type RunState = { running?: { started?: number } | null; queued?: number; pendingPrompt?: any };

/**
 * Concilia o que está na tela com o que a ponte diz agora.
 * Entre o evento `start` e o processo subir (memória, roteamento, troca de provedor) a ponte responde
 * `running: null` com `queued >= 1`: isso ainda é trabalho em andamento, não ocioso.
 */
export function reconcileLive(l: Live | null, st: RunState, lastUserAt = 0): Live | null {
  const prompts = st.pendingPrompt?.id ? [st.pendingPrompt] : [];
  if (st.running) {
    const started = Number(st.running.started) || l?.started || Date.now();
    if (l && ((l.local && Math.abs(l.started - started) < 60000) || l.started === started || (!l.texts.length && !l.tools.length))) {
      const next = l.prompts.length || !prompts.length ? l : { ...l, prompts };
      return next.started === started && !next.local ? next : { ...next, started, local: false };
    }
    return newLive(started, { prompts });
  }
  if (Number(st.queued) > 0) return l || newLive(lastUserAt || Date.now(), { local: true, prompts });
  return null;
}
