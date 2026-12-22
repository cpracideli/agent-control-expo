// Tela ao vivo (noVNC) numa WebView apontando para a mesma página que o iframe do painel web usa.
// Autenticação: o documento recebe o header Cookie (authHeaders) e o script injetado antes do conteúdo grava
// acp_session no cookie jar da WebView, para o módulo noVNC e o WebSocket /api/bridge/computer/ws.
// Se a primeira carga voltar 401 (header Cookie ignorado pela plataforma), recarrega uma vez: o cookie já está no jar.
import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { authHeaders } from '@/lib/api';
import { computerUrls } from '@/lib/computer/api';
import { VIEWER_INJECTED_AFTER, postScript, viewerInjectedBefore } from '@/lib/computer/viewerBridge';

export type ViewerHandle = { post: (msg: any) => boolean };

type Props = {
  onViewerMessage: (msg: any) => void;
  onLoadEnd?: () => void;
  onAuthRetry?: () => void;
};

const ComputerViewer = forwardRef<ViewerHandle, Props>(function ComputerViewer({ onViewerMessage, onLoadEnd, onAuthRetry }, ref) {
  const web = useRef<WebView<object>>(null);
  const loaded = useRef(false);
  const retried = useRef(false);
  const source = useMemo(() => ({ uri: computerUrls.viewer(true), headers: authHeaders() }), []);
  const before = useMemo(() => viewerInjectedBefore(), []);

  useImperativeHandle(ref, () => ({
    post: (msg: any) => {
      if (!web.current || !loaded.current) return false;
      try { web.current.injectJavaScript(postScript(msg)); return true; } catch { return false; }
    },
  }), []);

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: any;
    try { msg = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (msg && typeof msg === 'object' && typeof msg.type === 'string') onViewerMessage(msg);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <WebView
        ref={web}
        source={source}
        style={{ flex: 1, backgroundColor: '#0b0d12' }}
        containerStyle={{ backgroundColor: '#0b0d12' }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        injectedJavaScriptBeforeContentLoaded={before}
        injectedJavaScript={VIEWER_INJECTED_AFTER}
        onMessage={onMessage}
        onLoadStart={() => { loaded.current = false; }}
        onLoadEnd={() => { loaded.current = true; onLoadEnd?.(); }}
        onHttpError={(e) => {
          if (e.nativeEvent.statusCode === 401 && !retried.current) {
            retried.current = true;
            onAuthRetry?.();
            setTimeout(() => web.current?.reload(), 150);
          }
        }}
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        scalesPageToFit={false}
        keyboardDisplayRequiresUserAction={false}
        hideKeyboardAccessoryView
        allowsBackForwardNavigationGestures={false}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        textInteractionEnabled={false}
        setSupportMultipleWindows={false}
        webviewDebuggingEnabled={__DEV__}
        {...(Platform.OS === 'android' ? { androidLayerType: 'hardware' as const } : null)}
      />
    </View>
  );
});

export default ComputerViewer;
