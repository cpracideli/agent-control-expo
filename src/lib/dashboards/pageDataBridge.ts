// Ponte window.PageData ↔ app nativo para a prévia em WebView.
//
// /api/page-preview/:id injeta no HTML um shim (PAGE_DATA_SHIM em server.js) que faz
//   parent.postMessage({ type: 'pagedata-req', rid, method, body }, '*')
// e espera de volta um evento 'message' com { type: 'pagedata-res', rid, ok, data | error, status } vindo de `parent`.
// Na WebView a página é o documento de topo (parent === window), então:
//  1) o script abaixo escuta os 'pagedata-req' postados na própria janela e repassa ao RN (ReactNativeWebView.postMessage);
//  2) o app responde com injectJavaScript(window.postMessage({type:'pagedata-res',…})) — e.source === window === parent,
//     exatamente o que o shim valida.

export const PAGEDATA_BRIDGE_JS = `(function(){
  if (window.__acpPageDataBridge) return; window.__acpPageDataBridge = true;
  window.addEventListener('message', function(e){
    var d = e.data;
    if (!d || typeof d !== 'object' || d.type !== 'pagedata-req') return;
    try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ __acp: 'pagedata', rid: d.rid, method: d.method, body: d.body })); } catch (err) {}
  });
})(); true;`;

export type PageDataReq = { rid: number | string; method: string; body?: unknown };

export function parseBridgeMessage(raw: string): PageDataReq | null {
  try {
    const m = JSON.parse(raw);
    if (m && m.__acp === 'pagedata' && m.rid !== undefined) return { rid: m.rid, method: String(m.method || ''), body: m.body };
  } catch { /* mensagem de outra origem */ }
  return null;
}

export const replyJs = (rid: PageDataReq['rid'], payload: { ok: boolean; data?: unknown; error?: string; status?: number }) =>
  `(function(){ try { window.postMessage(${JSON.stringify({ type: 'pagedata-res', rid, ...payload })}, '*'); } catch (e) {} })(); true;`;
