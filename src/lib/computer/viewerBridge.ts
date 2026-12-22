// Ponte postMessage entre o viewer noVNC (página servida pelo bridge em /api/bridge/computer/viewer) e o app.
//
// No web o viewer roda num <iframe> e fala com o painel via parent.postMessage (same-origin, contrato
// onda2-contrato-frontend.md §3). Na WebView o viewer é o documento de topo, então `parent === window`.
// Este script (injetado antes do conteúdo) faz:
//  1. Autenticação por token Bearer na WebView:
//     - Anexa `?token=<token>` em conexões WebSocket same-origin (ex.: /api/bridge/computer/ws) caso ainda não tenham.
//     - Injeta `Authorization: Bearer <token>` em `fetch` same-origin.
//     - Espelha o token de sessão no cookie `acp_session` da WebView apenas para sub-recursos estáticos
//       (`<script type="module" src="./novnc/core/rfb.js">`) que não recebem headers de `source`.
//  2. Viewer → app: intercepta window.postMessage para os tipos do contrato (computer-connected, -canvas-rect,
//     -view-state, -key-ack…) e repassa para window.ReactNativeWebView.postMessage (chega no onMessage).
//  3. App → viewer: window.__acpPost(msg) usa o postMessage original, então o evento chega com
//     source === parent e origin === location.origin, exatamente o que o viewer valida.
import { getBaseUrl, getSession } from '@/lib/api';

export const VIEWER_OUT_TYPES = [
  'computer-connecting', 'computer-connected', 'computer-disconnected', 'computer-canvas-rect',
  'computer-view-state', 'computer-key-ack', 'computer-clipboard-ack', 'computer-pointer-ack',
];

export function viewerInjectedBefore() {
  const token = getSession();
  const secure = /^https:/i.test(getBaseUrl());
  const cookie = token ? `acp_session=${token}; path=/; max-age=${30 * 86400}; SameSite=Lax${secure ? '; Secure' : ''}` : '';
  return `(function(){
  var TOK = ${JSON.stringify(token)};
  try { ${cookie ? `document.cookie = ${JSON.stringify(cookie)};` : ''} } catch (e) {}
  if (TOK && !window.__acpAuthPatched) {
    window.__acpAuthPatched = true;
    try {
      var OrigWS = window.WebSocket;
      if (OrigWS) {
        window.WebSocket = function (url, protocols) {
          try {
            var u = new URL(String(url), location.href);
            if (u.host === location.host && !u.searchParams.has('token')) {
              u.searchParams.set('token', TOK);
              url = u.toString();
            }
          } catch (e) {}
          return protocols !== undefined ? new OrigWS(url, protocols) : new OrigWS(url);
        };
        window.WebSocket.prototype = OrigWS.prototype;
        window.WebSocket.CONNECTING = OrigWS.CONNECTING;
        window.WebSocket.OPEN = OrigWS.OPEN;
        window.WebSocket.CLOSING = OrigWS.CLOSING;
        window.WebSocket.CLOSED = OrigWS.CLOSED;
      }
    } catch (e) {}
    try {
      var origFetch = window.fetch;
      if (origFetch) {
        window.fetch = function (input, init) {
          try {
            var raw = typeof input === 'string' ? input : (input && input.url ? input.url : '');
            var u = new URL(raw, location.href);
            if (u.origin === location.origin) {
              var nextInit = Object.assign({}, init || {});
              var h = new Headers(nextInit.headers || (typeof input !== 'string' && input && input.headers) || undefined);
              if (!h.has('Authorization')) h.set('Authorization', 'Bearer ' + TOK);
              nextInit.headers = h;
              return origFetch.call(this, input, nextInit);
            }
          } catch (e) {}
          return origFetch.apply(this, arguments);
        };
      }
    } catch (e) {}
  }
  if (window.__acpBridge) return; window.__acpBridge = true;
  var OUT = ${JSON.stringify(Object.fromEntries(VIEWER_OUT_TYPES.map((t) => [t, 1])))};
  var orig = window.postMessage;
  window.__acpPost = function (d) { try { orig.call(window, d, location.origin); } catch (e) {} };
  window.postMessage = function (d) {
    if (d && typeof d === 'object' && OUT[d.type] && window.ReactNativeWebView) {
      try { window.ReactNativeWebView.postMessage(JSON.stringify(d)); } catch (e) {}
      return;
    }
    return orig.apply(window, arguments);
  };
})(); true;`;
}

// Depois do load: impede o zoom da própria WebView (a pinça é do viewer, no modo Pan) e remove o overscroll.
export const VIEWER_INJECTED_AFTER = `(function(){
  try {
    var m = document.querySelector('meta[name=viewport]');
    if (!m) { m = document.createElement('meta'); m.name = 'viewport'; document.head.appendChild(m); }
    m.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.webkitUserSelect = 'none';
  } catch (e) {}
})(); true;`;

export const postScript = (msg: unknown) => `window.__acpPost && window.__acpPost(${JSON.stringify(msg)}); true;`;
