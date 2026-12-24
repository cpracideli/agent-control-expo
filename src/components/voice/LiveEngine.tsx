// WebView oculta com o motor de voz em tempo real (nativo: iOS/Android). Ver src/lib/voice/engineHtml.ts.
import React, { useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { getBaseUrl } from '@/lib/api';
import { VOICE_ENGINE_HTML, type EngineCommand, type EngineEvent } from '@/lib/voice/engineHtml';

export type LiveEngineHandle = { send: (c: EngineCommand) => void };
type Props = { ref?: React.Ref<LiveEngineHandle>; onEvent: (e: EngineEvent) => void };

export function LiveEngine({ ref, onEvent }: Props) {
  const web = useRef<WebView<object>>(null);
  // baseUrl https dá à página uma origem segura: sem isso o WebKit não expõe getUserMedia/AudioWorklet.
  const source = useMemo(() => ({ html: VOICE_ENGINE_HTML, baseUrl: getBaseUrl() + '/' }), []);
  useImperativeHandle(ref, () => ({
    send: (c) => web.current?.injectJavaScript(`window.__voice && window.__voice(${JSON.stringify(c)}); true;`),
  }), []);
  return (
    <View pointerEvents="none" style={s.box} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView
        ref={web}
        source={source}
        style={s.web}
        originWhitelist={['*']}
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        onMessage={(e: WebViewMessageEvent) => {
          try { onEvent(JSON.parse(e.nativeEvent.data)); } catch {}
        }}
        onError={() => onEvent({ type: 'fallback', reason: 'motor de voz não carregou' })}
        onContentProcessDidTerminate={() => onEvent({ type: 'error', message: 'O iOS encerrou o áudio da ligação.', fatal: true })}
        webviewDebuggingEnabled={__DEV__}
      />
    </View>
  );
}

// Precisa ficar montada e na hierarquia (não 0x0): fora dela o iOS suspende a página.
const s = StyleSheet.create({
  box: { position: 'absolute', width: 2, height: 2, left: 0, bottom: 0, opacity: 0.02, overflow: 'hidden' },
  web: { width: 2, height: 2, backgroundColor: 'transparent' },
});
