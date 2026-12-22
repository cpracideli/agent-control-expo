// Converte hashes do painel web (#/board/ID, #/chat/ID, #/inbox?draft=X…) em rotas do Expo Router.
export function hashToRoute(href?: string): any | null {
  const raw = String(href || '');
  const i = raw.indexOf('#');
  const h = (i >= 0 ? raw.slice(i + 1) : raw).replace(/^\/+/, '');
  if (!h) return null;
  const [pathPart, query = ''] = h.split('?');
  const [first, ...rest] = pathPart.split('/').filter(Boolean);
  if (!first) return null;
  const params: Record<string, string> = {};
  query.split('&').filter(Boolean).forEach((kv) => { const [a, b = ''] = kv.split('='); params[decodeURIComponent(a)] = decodeURIComponent(b); });
  const id = rest.length ? decodeURIComponent(rest.join('/')) : '';
  const map: Record<string, string> = { traces: 'command', dashboards: 'dashboards', pages: 'dashboards' };
  const name = map[first] || first;
  if (first === 'traces') params.tab = params.tab || 'flow';
  if (id) {
    if (name === 'chat') params.chat = id;
    else if (name === 'board') params.ticket = id;
    else params.id = id;
  }
  return { pathname: '/' + name, params };
}
