// Versão web: o mesmo motor num <iframe> (react-native-webview não existe na web).
import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { VOICE_ENGINE_HTML, type EngineCommand, type EngineEvent } from '@/lib/voice/engineHtml';

type Props = { ref?: React.Ref<{ send: (c: EngineCommand) => void }>; onEvent: (e: EngineEvent) => void };

export function LiveEngine({ ref, onEvent }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const handler = useRef(onEvent);
  useEffect(() => { handler.current = onEvent; });
  useEffect(() => {
    const on = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || typeof ev.data?.acpVoice !== 'string') return;
      try { handler.current(JSON.parse(ev.data.acpVoice)); } catch {}
    };
    window.addEventListener('message', on);
    // srcDoc só depois do listener, para não perder o evento 'boot'.
    if (frame.current) frame.current.srcdoc = VOICE_ENGINE_HTML;
    return () => window.removeEventListener('message', on);
  }, []);
  useImperativeHandle(ref, () => ({
    send: (c) => frame.current?.contentWindow?.postMessage({ acpVoiceCmd: c }, '*'),
  }), []);
  return <iframe ref={frame} title="voz" allow="microphone; autoplay" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, border: 0 }} />;
}
