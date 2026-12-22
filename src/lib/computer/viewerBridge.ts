// Ponte postMessage entre o viewer noVNC (página servida pelo painel em /api/bridge/computer/viewer) e o app.
//
// No web o viewer roda num <iframe> e fala com o painel via parent.postMessage (same-origin, contrato
// onda2-contrato-frontend.md §3). Na WebView o viewer é o documento de topo, então `parent === window`.
// Este script (injetado antes do conteúdo) faz duas coisas:
//  1. Viewer → app: intercepta window.postMessage para os tipos do contrato (computer-connected, -canvas-rect,
//     -view-state, -key-ack…) e repassa para window.ReactNativeWebView.postMessage (chega no onMessage).
//  2. App → viewer: window.__acpPost(msg) usa o postMessage original, então o evento chega com
//     source === parent e origin === location.origin, exatamente o que o viewer valida.
// Também grava o cookie de sessão no jar da WebView: os headers de `source` só valem para o documento
// principal (no Android), mas o módulo noVNC (./novnc/core/rfb.js) e o WebSocket /api/bridge/computer/ws
// precisam do cookie acp_session — o server.js autentica tudo isso por cookie (validSession).
import { getBaseUrl, getSession } from '@/lib/api';

export const VIEWER_OUT_TYPES = [
  'computer-connecting', 'computer-connected', 'computer-disconnected', 'computer-canvas-rect',
  'computer-view-state', 'computer-key-ack', 'computer-clipboard-ack', 'computer-pointer-ack',
];

export function viewerInjectedBefore() {
  const session = getSession();
  const secure = /^https:/i.test(getBaseUrl());
  const cookie = session ? `acp_session=${session}; path=/; max-age=${30 * 86400}; SameSite=Lax${secure ? '; Secure' : ''}` : '';
  return `(function(){
  try { ${cookie ? `document.cookie = ${JSON.stringify(cookie)};` : ''} } catch (e) {}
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
