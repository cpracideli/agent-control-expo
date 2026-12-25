// Ponte window.PageData ↔ app nativo para a prévia em WebView.
//
// Modelo de segurança: o HTML de uma Página é conteúdo não confiável.
// - O app baixa o HTML com a sessão e o entrega pronto ao WebView: o token nunca chega à página
//   (nem no JS injetado, nem em header de navegação).
// - A página roda numa origem própria e inexistente (pageOrigin), sem relação com a origem da API.
// - A ponte só entende GET/PUT/PATCH dos dados da PRÓPRIA Página. O id vem do app, nunca da mensagem;
//   guardBridgeMessage recusa qualquer campo a mais (path, url, headers...), id alheio ou outro método.
// - Só o frame principal conhece a chave da ponte: iframes de terceiros não conseguem usá-la.
//
// Este arquivo não importa nada do app para poder ser testado direto no Node (npm test).

export const PAGE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
export const PAGE_DATA_METHODS = ['GET', 'PUT', 'PATCH'] as const;
export type PageDataMethod = (typeof PAGE_DATA_METHODS)[number];
export const MAX_BRIDGE_MESSAGE = 5 * 1024 * 1024;

export type PageDataReq = { rid: number | string; method: PageDataMethod; body?: Record<string, unknown> };
export type GuardResult =
  | { kind: 'ignore' }
  | { kind: 'deny'; rid: number | string; status: number; error: string }
  | { kind: 'ok'; req: PageDataReq };

const ALLOWED_KEYS = new Set(['__acp', 'key', 'rid', 'id', 'method', 'body']);

// Rota da API dos dados de uma Página; lança se o id puder escapar do caminho (ex.: '..').
export function pageDataPath(id: string): string {
  if (typeof id !== 'string' || !PAGE_ID_RE.test(id)) throw new Error('Página inválida');
  return '/bridge/pages/' + id + '/data';
}

export function isPageDataMethod(m: unknown): m is PageDataMethod {
  return typeof m === 'string' && (PAGE_DATA_METHODS as readonly string[]).includes(m);
}

// Origem isolada por Página (.invalid nunca resolve, RFC 2606): mantém localStorage separado entre Páginas.
export function pageOrigin(id: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < id.length; i++) {
    h1 = Math.imul(h1 ^ id.charCodeAt(i), 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) + id.charCodeAt(i)) >>> 0;
  }
  return `https://p-${h1.toString(36)}-${h2.toString(36)}.pagina.invalid`;
}

const isOwnUrl = (url: string, origin: string) =>
  url === origin || url.startsWith(origin + '/') || url.startsWith(origin + '#') || url.startsWith(origin + '?');
const isBlank = (url: string) => url === 'about:blank' || url.startsWith('about:blank#');

// Origem de quem mandou a mensagem: o iOS informa a URL do frame; o Android, a origem (ou about:blank em WebView antigo).
export function isTrustedSender(url: unknown, origin: string): boolean {
  return typeof url === 'string' && (isOwnUrl(url, origin) || isBlank(url));
}

export type NavDecision = 'allow' | 'external' | 'block';

// O frame principal só carrega a própria prévia. Link externo vai para o navegador do sistema, sem a ponte.
export function decideNavigation(url: string, isTopFrame: boolean | undefined, origin: string): NavDecision {
  if (isBlank(url)) return 'allow';
  if (isTopFrame === false) return /^(https?|data|blob|about):/i.test(url) ? 'allow' : 'block';
  // Mesma prévia: só a raiz (carga inicial e âncoras #). Caminho relativo não existe nesta origem.
  if (isOwnUrl(url, origin)) return /^\/?(#.*)?$/.test(url.slice(origin.length)) ? 'allow' : 'block';
  return /^(https?|mailto|tel):/i.test(url) ? 'external' : 'block';
}

export function guardBridgeMessage(raw: unknown, ctx: { pageId: string; key: string; senderUrl: unknown; origin: string }): GuardResult {
  if (typeof raw !== 'string' || !ctx.key || !isTrustedSender(ctx.senderUrl, ctx.origin)) return { kind: 'ignore' };
  if (raw.length > MAX_BRIDGE_MESSAGE) return { kind: 'ignore' };
  let m: any;
  try { m = JSON.parse(raw); } catch { return { kind: 'ignore' }; }
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.__acp !== 'pagedata' || m.key !== ctx.key) return { kind: 'ignore' };
  const rid = m.rid;
  if (!((typeof rid === 'string' && rid.length > 0 && rid.length <= 64) || (typeof rid === 'number' && Number.isFinite(rid)))) return { kind: 'ignore' };

  const deny = (status: number, error: string): GuardResult => ({ kind: 'deny', rid, status, error });
  if (Object.keys(m).some((k) => !ALLOWED_KEYS.has(k))) return deny(403, 'Pedido não permitido');
  if (!PAGE_ID_RE.test(ctx.pageId)) return deny(403, 'Página inválida');
  if (m.id !== undefined && m.id !== ctx.pageId) return deny(403, 'Acesso só aos dados da própria Página');
  if (!isPageDataMethod(m.method)) return deny(405, 'Método não permitido');
  if (m.method === 'GET') return { kind: 'ok', req: { rid, method: 'GET' } };
  const body = m.body ?? {};
  if (typeof body !== 'object' || Array.isArray(body)) return deny(400, 'Os dados devem ser um objeto JSON');
  return { kind: 'ok', req: { rid, method: m.method, body } };
}

// Chave por montagem da prévia; não é credencial da API, só separa o frame principal dos iframes.
export function newBridgeKey(): string {
  const c = (globalThis as any).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    return Array.from(c.getRandomValues(new Uint8Array(16)) as Uint8Array, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 12)).join('');
}

export function buildPageDataBridgeJs(key: string): string {
  return `(function(){
  if (window.__acpPageDataBridge) return;
  window.__acpPageDataBridge = true;
  var key = ${JSON.stringify(key)};
  var pending = Object.create(null);
  var seq = 0;

  function postToNative(rid, method, body) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify({ __acp: 'pagedata', key: key, rid: rid, method: method, body: body }));
        return true;
      }
    } catch (err) {}
    return false;
  }

  function rpc(method, body) {
    return new Promise(function(resolve, reject) {
      var rid = 'rn_' + (++seq);
      pending[rid] = { resolve: resolve, reject: reject };
      if (!postToNative(rid, method, body)) {
        delete pending[rid];
        reject(new Error('Ponte PageData indisponível'));
      }
    });
  }

  var api = {
    url: '',
    get: function() { return rpc('GET'); },
    set: function(data) { return rpc('PUT', data || {}); },
    patch: function(data) { return rpc('PATCH', data || {}); }
  };

  try {
    Object.defineProperty(window, 'PageData', {
      configurable: true,
      enumerable: true,
      get: function() { return api; },
      set: function() {}
    });
  } catch (e) {
    window.PageData = api;
  }

  window.__acpPageDataReply = function(res) {
    var entry = res && typeof res === 'object' ? pending[res.rid] : null;
    if (!entry) return false;
    delete pending[res.rid];
    if (res.ok) entry.resolve(res.data);
    else {
      var err = new Error(res.error || ('Erro ' + (res.status || 0)));
      err.status = res.status || 0;
      entry.reject(err);
    }
    return true;
  };

  // Shim do servidor: no WebView parent === window. Mensagens de iframes são ignoradas.
  window.addEventListener('message', function(e) {
    var d = e && e.data;
    if (!e || e.source !== window || !d || typeof d !== 'object' || d.type !== 'pagedata-req') return;
    postToNative(d.rid, d.method, d.body);
  });
})(); true;`;
}

export const replyJs = (rid: PageDataReq['rid'], payload: { ok: boolean; data?: unknown; error?: string; status?: number }) => {
  const msg = JSON.stringify({ type: 'pagedata-res', rid, ...payload })
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `(function(){ try { var m = ${msg}; if (!(window.__acpPageDataReply && window.__acpPageDataReply(m))) { window.postMessage(m, '*'); } } catch (e) {} })(); true;`;
};
