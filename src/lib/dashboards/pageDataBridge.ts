// Ponte window.PageData ↔ app nativo para a prévia em WebView.
//
// Define window.PageData diretamente sobre ReactNativeWebView.postMessage (sem race condition
// com scripts inline no Android e sem depender de e.source === parent), mantém compatibilidade
// com o listener 'pagedata-req' do shim do servidor e injeta Authorization Bearer em chamadas
// fetch() same-origin quando a página não informar o header (ex.: áudio/sub-recursos do bridge).

export function buildPageDataBridgeJs(token = ''): string {
  const tokenJson = JSON.stringify(String(token || ''));
  return `(function(){
  if (window.__acpPageDataBridge) {
    if (typeof window.__acpSetToken === 'function') window.__acpSetToken(${tokenJson});
    return;
  }
  window.__acpPageDataBridge = true;
  var authToken = ${tokenJson};
  window.__acpSetToken = function(t){ authToken = String(t || ''); };

  var pending = Object.create(null);
  var seq = 0;

  function postToNative(msg) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
        return true;
      }
    } catch (err) {}
    return false;
  }

  function rpc(method, body) {
    return new Promise(function(resolve, reject) {
      var rid = 'rn_' + (++seq);
      pending[rid] = { resolve: resolve, reject: reject };
      var ok = postToNative({ __acp: 'pagedata', rid: rid, method: method, body: body });
      if (!ok) {
        delete pending[rid];
        reject(new Error('Ponte PageData indisponível'));
      }
    });
  }

  var api = {
    url: '',
    get: function() { return rpc('GET'); },
    set: function(data) { return rpc('PUT', data); },
    patch: function(data) { return rpc('PATCH', data); }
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
    if (!res || typeof res !== 'object') return false;
    var entry = pending[res.rid];
    if (entry) {
      delete pending[res.rid];
      if (res.ok) entry.resolve(res.data);
      else {
        var err = new Error(res.error || ('Erro ' + (res.status || 0)));
        err.status = res.status || 0;
        entry.reject(err);
      }
      return true;
    }
    return false;
  };

  // Mantém encaminhamento para mensagens 'pagedata-req' vindas do shim do servidor ou subframes.
  window.addEventListener('message', function(e) {
    var d = e && e.data;
    if (!d || typeof d !== 'object' || d.type !== 'pagedata-req') return;
    postToNative({ __acp: 'pagedata', rid: d.rid, method: d.method, body: d.body });
  });

  // Injeta Authorization Bearer em fetch() same-origin quando não houver header Authorization.
  if (typeof window.fetch === 'function' && !window.__acpFetchPatched) {
    window.__acpFetchPatched = true;
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        if (authToken) {
          var rawUrl = typeof input === 'string' ? input : (input && typeof input.url === 'string' ? input.url : '');
          if (rawUrl) {
            var resolved = new URL(rawUrl, window.location.href);
            if (resolved.origin === window.location.origin) {
              var hasAuth = false;
              if (init && init.headers) {
                if (typeof Headers !== 'undefined' && init.headers instanceof Headers) {
                  hasAuth = init.headers.has('authorization');
                } else if (Array.isArray(init.headers)) {
                  hasAuth = init.headers.some(function(pair) { return pair && String(pair[0]).toLowerCase() === 'authorization'; });
                } else if (typeof init.headers === 'object') {
                  hasAuth = Object.keys(init.headers).some(function(k) { return k.toLowerCase() === 'authorization'; });
                }
              } else if (typeof Request !== 'undefined' && input instanceof Request && input.headers) {
                hasAuth = input.headers.has('authorization');
              }
              if (!hasAuth) {
                var headers = new Headers((init && init.headers) || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined));
                headers.set('Authorization', 'Bearer ' + authToken);
                var nextInit = Object.assign({}, init || {}, { headers: headers });
                return origFetch(input, nextInit);
              }
            }
          }
        }
      } catch (err) {}
      return origFetch(input, init);
    };
  }
})(); true;`;
}

export const PAGEDATA_BRIDGE_JS = buildPageDataBridgeJs('');

export type PageDataReq = { rid: number | string; method: string; body?: unknown };

export function parseBridgeMessage(raw: string): PageDataReq | null {
  try {
    const m = JSON.parse(raw);
    if (m && m.__acp === 'pagedata' && m.rid !== undefined) return { rid: m.rid, method: String(m.method || ''), body: m.body };
  } catch { /* mensagem de outra origem */ }
  return null;
}

export const replyJs = (rid: PageDataReq['rid'], payload: { ok: boolean; data?: unknown; error?: string; status?: number }) => {
  const msg = JSON.stringify({ type: 'pagedata-res', rid, ...payload })
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `(function(){ try { var m = ${msg}; if (!(window.__acpPageDataReply && window.__acpPageDataReply(m))) { window.postMessage(m, '*'); } } catch (e) {} })(); true;`;
};
