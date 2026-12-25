// Prévia ao vivo de uma Página: WebView (iOS/Android) ou iframe sandbox (Web) com a ponte window.PageData.
// Nos dois casos o app baixa /api/page-preview/ID com a sessão e entrega só o HTML; o token não chega à página.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useTheme } from '@/constants/theme';
import { authHeaders, getBaseUrl } from '@/lib/api';
import { pagesApi, type PageItem } from '@/lib/dashboards/api';
import { buildPageDataBridgeJs, decideNavigation, guardBridgeMessage, newBridgeKey, pageOrigin, replyJs } from '@/lib/dashboards/pageDataBridge';
import { SmallBtn } from '@/components/ops/kit';

// Baixa o HTML da prévia com a sessão do app.
function usePageHtml(uri: string) {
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

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { html, err, retry, setErr };
}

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
  const { html, err, retry } = usePageHtml(uri);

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
          <SmallBtn icon="refresh" sf="arrow.clockwise" label="Tentar de novo" onPress={retry} />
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
  const uri = `${getBaseUrl()}/api/page-preview/${encodeURIComponent(page.id)}?v=${rev}`;
  const Preview = Platform.OS === 'web' ? WebPagePreview : NativePagePreview;
  return <Preview key={page.id} page={page} uri={uri} onData={onData} style={style} />;
}

function NativePagePreview({ page, uri, onData, style }: { page: PageItem; uri: string; onData?: () => void; style?: ViewStyle }) {
  const t = useTheme();
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const onDataRef = useRef(onData);
  useEffect(() => {
    onDataRef.current = onData;
  });
  const { html, err, retry, setErr } = usePageHtml(uri);
  const [key] = useState(newBridgeKey);
  const origin = useMemo(() => pageOrigin(page.id), [page.id]);
  const bridgeJs = useMemo(() => buildPageDataBridgeJs(key), [key]);
  const source = useMemo(() => ({ html: html || '', baseUrl: origin + '/' }), [html, origin]);

  const onMessage = useCallback(async (e: WebViewMessageEvent) => {
    const g = guardBridgeMessage(e.nativeEvent.data, { pageId: page.id, key, senderUrl: e.nativeEvent.url, origin });
    if (g.kind === 'ignore') return;
    if (g.kind === 'deny') {
      ref.current?.injectJavaScript(replyJs(g.rid, { ok: false, error: g.error, status: g.status }));
      return;
    }
    const { rid, method, body } = g.req;
    try {
      const data = await pagesApi.dataRpc(page.id, method, body);
      ref.current?.injectJavaScript(replyJs(rid, { ok: true, data }));
      if (method !== 'GET') onDataRef.current?.();
    } catch (er: any) {
      ref.current?.injectJavaScript(replyJs(rid, { ok: false, error: er?.message || 'Erro', status: er?.status || 0 }));
    }
  }, [page.id, key, origin]);

  return (
    <View style={[{ flex: 1, backgroundColor: '#ffffff', borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }, style]}>
      {err ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16, backgroundColor: t.cardAlt }}>
          <Text style={{ color: t.danger, textAlign: 'center', fontWeight: '500' }}>{err}</Text>
          <SmallBtn icon="refresh" sf="arrow.clockwise" label="Tentar de novo" onPress={retry} />
        </View>
      ) : html === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt }}>
          <ActivityIndicator color={t.accent} />
        </View>
      ) : (
        <WebView
          ref={ref as any}
          source={source}
          // '*' só para toda navegação passar por onShouldStartLoadWithRequest, que é quem decide.
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          nestedScrollEnabled
          sharedCookiesEnabled={false}
          thirdPartyCookiesEnabled={false}
          allowFileAccess={false}
          injectedJavaScriptBeforeContentLoaded={bridgeJs}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly
          injectedJavaScript={bridgeJs}
          injectedJavaScriptForMainFrameOnly
          onMessage={onMessage}
          onError={(e) => setErr(e.nativeEvent.description || 'Falha ao carregar a prévia.')}
          onShouldStartLoadWithRequest={(r) => {
            const nav = decideNavigation(r.url, (r as { isTopFrame?: boolean }).isTopFrame, origin);
            if (nav === 'external') Linking.openURL(r.url).catch(() => {});
            return nav === 'allow';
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
