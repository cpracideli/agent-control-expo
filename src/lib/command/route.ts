// Converte os params da rota /command (Expo Router) no estado de rota do painel
// (equivalente a parseTraceHash / buildTraceHash para #/command, #/command/flow, #/traces).
export type CommandTab = 'hoje' | 'flow';
export type TraceRoute = { tab: CommandTab; chatId: string; scope: 'run' | 'chat'; traceId: string };

const one = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v)).trim();

// Aceita chat com ou sem prefixo ("web:abc" ou "abc" → "web:abc"; "whatsapp:…" fica como está).
export const normChatId = (raw: string) => (!raw ? '' : raw.includes(':') ? raw : 'web:' + raw);

export function parseCommandParams(p: Record<string, unknown>): TraceRoute & { botId: string } {
  const rawTab = one(p.tab).toLowerCase();
  let id = one(p.id);
  // hashToRoute('#/command/flow/ID') gera id = 'flow/ID'
  let fromPath = false;
  if (/^flow(\/|$)/i.test(id)) { fromPath = true; id = id.replace(/^flow\/?/i, ''); }
  const chatId = normChatId(one(p.chat) || one(p.chatId));
  const traceId = one(p.trace) || one(p.traceId) || id;
  const botId = one(p.botId) || one(p.bot);
  const isFlow = rawTab === 'flow' || rawTab === 'traces' || fromPath || Boolean(chatId || traceId);
  const rawScope = one(p.scope).toLowerCase();
  let scope: 'run' | 'chat' = 'run';
  if (chatId) scope = rawScope === 'chat' || rawScope === 'run' ? (rawScope as any) : traceId ? 'run' : 'chat';
  return { tab: isFlow && rawTab !== 'hoje' && rawTab !== 'overview' ? 'flow' : 'hoje', chatId, scope, traceId, botId };
}

// Params para router.setParams (strings vazias limpam).
export function routeToParams(r: TraceRoute, botId = '') {
  return {
    tab: r.tab,
    chat: r.tab === 'flow' ? r.chatId : '',
    scope: r.tab === 'flow' && r.chatId ? r.scope : '',
    trace: r.tab === 'flow' ? r.traceId : '',
    id: '',
    botId: r.tab === 'flow' ? botId : '',
  };
}

export const routeKey = (r: TraceRoute) => [r.tab, r.chatId, r.scope, r.traceId].join('|');
