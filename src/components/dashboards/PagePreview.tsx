// Prévia ao vivo de uma Página: WebView em /api/page-preview/ID (mesma rota do web) com a ponte window.PageData.
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useTheme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { pagesApi, previewUrl, type PageItem } from '@/lib/dashboards/api';
import { PAGEDATA_BRIDGE_JS, parseBridgeMessage, replyJs } from '@/lib/dashboards/pageDataBridge';
import { SmallBtn } from '@/components/ops/kit';

export default function PagePreview({ page, rev = 0, onData, style }: { page: PageItem; rev?: number; onData?: () => void; style?: ViewStyle }) {
  const t = useTheme();
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const onDataRef = useRef(onData);
  onDataRef.current = onData;
  const [err, setErr] = useState('');
  const [nonce, setNonce] = useState(0);
  const uri = previewUrl(page, rev);
  const prefix = uri.split('?')[0];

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

  return (
    <View style={[{ flex: 1, backgroundColor: '#ffffff', borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }, style]}>
      {err ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16, backgroundColor: t.cardAlt }}>
          <Text style={{ color: t.danger, textAlign: 'center', fontWeight: '500' }}>{err}</Text>
          <SmallBtn icon="refresh" sf="arrow.clockwise" label="Tentar de novo" onPress={() => { setErr(''); setNonce((n) => n + 1); }} />
        </View>
      ) : (
        <WebView
          key={uri + '#' + nonce}
          ref={ref as any}
          source={{ uri, headers: authHeaders() }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          injectedJavaScriptBeforeContentLoaded={PAGEDATA_BRIDGE_JS}
          injectedJavaScript={PAGEDATA_BRIDGE_JS}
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
