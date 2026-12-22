// Tela ao vivo (noVNC) numa WebView apontando para /api/bridge/computer/viewer do bridge.
// Autenticação: o documento recebe `Authorization: Bearer <token>` (authHeaders), o WebSocket recebe `?token=`
// e o script injetado antes do conteúdo garante Bearer em fetch, `?token=` em WebSocket e token em cookie para sub-recursos.
// Se a primeira carga voltar 401 (header ignorado pela plataforma), recarrega uma vez após o script rodar.
import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { authHeaders, getSession } from '@/lib/api';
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
  const token = getSession();
  const source = useMemo(() => ({ uri: computerUrls.viewer(true), headers: authHeaders() }), [token]);
  const before = useMemo(() => viewerInjectedBefore(), [token]);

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
        style={{ flex: 1, backgroundColor: '#000000' }}
        containerStyle={{ backgroundColor: '#000000' }}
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
