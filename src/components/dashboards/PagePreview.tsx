// Prévia ao vivo de uma Página: WebView (iOS/Android) ou iframe (Web) em /api/page-preview/ID com a ponte window.PageData.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useTheme } from '@/constants/theme';
import { authHeaders, getBaseUrl, getToken } from '@/lib/api';
import { pagesApi, type PageItem } from '@/lib/dashboards/api';
import { buildPageDataBridgeJs, parseBridgeMessage, replyJs } from '@/lib/dashboards/pageDataBridge';
import { SmallBtn } from '@/components/ops/kit';

function WebPagePreview({
  page,
  uri,
  onData,
  style,
}: {
  page: PageItem;
  uri: string;
  onData?: () => void;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const iframeRef = useRef<any>(null);
  const onDataRef = useRef(onData);
  useEffect(() => {
    onDataRef.current = onData;
  });
  const [nonce, setNonce] = useState(0);
  const [html, setHtml] = useState<string | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    const raf = requestAnimationFrame(() => {
      if (alive) {
        setErr('');
        setHtml(null);
      }
    });
    fetch(uri, { headers: authHeaders(), signal: ctrl.signal, credentials: 'omit' })
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(r.status === 401 ? 'Sessão expirada — entre de novo.' : `Página indisponível (HTTP ${r.status}).`);
        }
        return r.text();
      })
      .then((text) => {
        if (alive) setHtml(text);
      })
      .catch((e: any) => {
        if (alive && e?.name !== 'AbortError') setErr(e?.message || 'Falha ao carregar a prévia.');
      });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ctrl.abort();
    };
  }, [uri, nonce]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handler = async (e: MessageEvent) => {
      const d = e?.data;
      const win = iframeRef.current?.contentWindow;
      if (!win || e.source !== win || !d || d.type !== 'pagedata-req') return;
      const m = String(d.method || '').toUpperCase();
      try {
        const data = await pagesApi.dataRpc(page.id, m, d.body);
        win.postMessage({ type: 'pagedata-res', rid: d.rid, ok: true, data }, '*');
        if (m !== 'GET') onDataRef.current?.();
      } catch (er: any) {
        win.postMessage({ type: 'pagedata-res', rid: d.rid, ok: false, error: er?.message || 'Erro', status: er?.status || 0 }, '*');
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [page.id]);

  return (
    <View style={[{ flex: 1, backgroundColor: '#ffffff', borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }, style]}>
      {err ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16, backgroundColor: t.cardAlt }}>
          <Text style={{ color: t.danger, textAlign: 'center', fontWeight: '500' }}>{err}</Text>
          <SmallBtn icon="refresh" sf="arrow.clockwise" label="Tentar de novo" onPress={() => setNonce((n) => n + 1)} />
        </View>
      ) : html === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt }}>
          <ActivityIndicator color={t.accent} />
        </View>
      ) : (
        React.createElement('iframe', {
          ref: iframeRef,
          title: page.title || page.id,
          srcDoc: html,
          sandbox: 'allow-scripts allow-forms allow-popups allow-modals',
          style: { width: '100%', height: '100%', border: 0, display: 'block', background: '#ffffff' },
        })
      )}
    </View>
  );
}

export default function PagePreview({ page, rev = 0, onData, style }: { page: PageItem; rev?: number; onData?: () => void; style?: ViewStyle }) {
  const t = useTheme();
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const onDataRef = useRef(onData);
  useEffect(() => {
    onDataRef.current = onData;
  });
  const errScope = `${page.id}#${rev}`;
  const [errState, setErrState] = useState<{ scope: string; msg: string }>({ scope: '', msg: '' });
  const err = errState.scope === errScope ? errState.msg : '';
  const setErr = useCallback((msg: string) => {
    setErrState({ scope: errScope, msg });
  }, [errScope]);
  const [nonce, setNonce] = useState(0);

  const prefix = `${getBaseUrl()}/api/page-preview/${encodeURIComponent(page.id)}`;
  const uri = `${prefix}?v=${rev}-${nonce}`;
  const token = getToken();
  const bridgeJs = useMemo(() => buildPageDataBridgeJs(token), [token]);

  const onMessage = useCallback(async (e: WebViewMessageEvent) => {
    const req = parseBridgeMessage(e.nativeEvent.data);
    if (!req) return;
    const m = req.method.toUpperCase();
    try {
      const data = await pagesApi.dataRpc(page.id, m, req.body);
      ref.current?.injectJavaScript(replyJs(req.rid, { ok: true, data }));
      if (m !== 'GET') onDataRef.current?.();
    } catch (er: any) {
      ref.current?.injectJavaScript(replyJs(req.rid, { ok: false, error: er?.message || 'Erro', status: er?.status || 0 }));
    }
  }, [page.id]);

  if (Platform.OS === 'web') {
    return <WebPagePreview page={page} uri={uri} onData={onData} style={style} />;
  }

  return (
    <View style={[{ flex: 1, backgroundColor: '#ffffff', borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }, style]}>
      {err ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16, backgroundColor: t.cardAlt }}>
          <Text style={{ color: t.danger, textAlign: 'center', fontWeight: '500' }}>{err}</Text>
          <SmallBtn icon="refresh" sf="arrow.clockwise" label="Tentar de novo" onPress={() => { setErr(''); setNonce((n) => n + 1); }} />
        </View>
      ) : (
        <WebView
          key={page.id + '#' + rev + '#' + nonce}
          ref={ref as any}
          source={{ uri, headers: authHeaders() }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          nestedScrollEnabled
          injectedJavaScriptBeforeContentLoaded={bridgeJs}
          injectedJavaScript={bridgeJs}
          onMessage={onMessage}
          startInLoadingState
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt }]}>
              <ActivityIndicator color={t.accent} />
            </View>
          )}
          onHttpError={(e) => { if (e.nativeEvent.url?.startsWith(prefix)) setErr(e.nativeEvent.statusCode === 401 ? 'Sessão expirada — entre de novo.' : `Página indisponível (HTTP ${e.nativeEvent.statusCode}).`); }}
          onError={(e) => setErr(e.nativeEvent.description || 'Falha ao carregar a prévia.')}
          // Links externos clicados na página abrem no navegador do sistema; a própria prévia e subframes carregam normalmente.
          onShouldStartLoadWithRequest={(r) => {
            if (r.url.startsWith(prefix) || r.url === 'about:blank' || r.url.startsWith('data:') || r.url.startsWith('blob:')) return true;
            if ((r as any).isTopFrame === false) return true;
            if (/^(https?|mailto|tel):/i.test(r.url)) { Linking.openURL(r.url).catch(() => {}); return false; }
            return false;
          }}
          setSupportMultipleWindows={false}
          allowsInlineMediaPlayback
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          style={{ flex: 1, backgroundColor: Platform.OS === 'android' ? '#ffffff' : 'transparent' }}
        />
      )}
    </View>
  );
}
