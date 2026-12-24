// Página oculta que hospeda o motor de voz em tempo real (Gemini Live) do painel.
//
// Por que uma WebView e não expo-audio: no iOS o AudioStream do expo-audio força a sessão `.record/.measurement`
// (derruba a reprodução e desliga o cancelamento de eco) e não há player de PCM em streaming no Expo Go.
// O WebKit entrega microfone com cancelamento de eco + Web Audio, então dá para falar e ouvir ao mesmo tempo.
import { wsUrl } from '@/lib/api';
import { VOICE_ENGINE_JS, VOICE_WORKLET_JS } from './engine.generated';

export type CallState = 'connecting' | 'listening' | 'thinking' | 'sending' | 'speaking' | 'muted' | 'idle' | 'error';
export type EngineEvent =
  | { type: 'boot' }
  | { type: 'state'; state: CallState }
  | { type: 'level'; input: number; output: number }
  | { type: 'ready'; model?: string; voice?: string }
  | { type: 'transcript'; role: 'user' | 'assistant'; text: string; delta: string; final: boolean; interrupted?: boolean }
  | { type: 'tool'; name: string; status: string; detail?: string }
  | { type: 'reconnecting'; active: boolean; reason?: string }
  | { type: 'error'; message: string; fatal?: boolean; micError?: boolean }
  | { type: 'fallback'; reason?: string };
export type EngineCommand =
  | { type: 'start'; url: string }
  | { type: 'mute'; muted: boolean }
  | { type: 'interrupt' }
  | { type: 'text'; text: string }
  | { type: 'resume' }
  | { type: 'stop' };

export function voiceWsUrl(chatId: string, bot: string, lang = 'pt-BR') {
  const q = [['chatId', chatId], ['bot', bot], ['lang', lang]]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return wsUrl('/api/bridge/voice/ws?' + q);
}

const HOST_JS = `
var __url = '', __session = null, __lv = { input: 0, output: 0 }, __lvTimer = 0;
var WORKLET_URL = URL.createObjectURL(new Blob([${JSON.stringify(VOICE_WORKLET_JS)}], { type: 'application/javascript' }));
var bridge = { voiceWsUrl: function () { return __url; } };
function setAudioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) {} }
function setCallAudioMode(on) { setAudioSession(on ? 'play-and-record' : 'auto'); }
function __emit(o) {
  var s = JSON.stringify(o);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (window.parent !== window) window.parent.postMessage({ acpVoice: s }, '*');
}
`;

const CONTROL_JS = `
window.__voice = function (c) {
  if (c.type === 'start') {
    if (__session) return;
    __url = c.url;
    __session = new VoiceLiveSession({
      onState: function (st) { __emit({ type: 'state', state: st }); },
      onLevel: function (l) {
        if (l.input !== undefined) __lv.input = l.input;
        if (l.output !== undefined) __lv.output = l.output;
        if (!__lvTimer) __lvTimer = setTimeout(function () {
          __lvTimer = 0; __emit({ type: 'level', input: __lv.input, output: __lv.output });
        }, 50);
      },
      onReady: function (i) { __emit({ type: 'ready', model: i.model, voice: i.voice }); },
      onTranscript: function (t) { __emit(Object.assign({ type: 'transcript' }, t)); },
      onTool: function (t) { __emit(Object.assign({ type: 'tool' }, t)); },
      onReconnecting: function (i) { __emit({ type: 'reconnecting', active: !!i.active, reason: i.reason || '' }); },
      onError: function (e) { __emit({ type: 'error', message: e.message || '', fatal: !!e.fatal, micError: !!e.micError }); },
      onFallbackClassic: function (r) { __emit({ type: 'fallback', reason: r || '' }); }
    });
    __session.start();
    return;
  }
  if (!__session) return;
  if (c.type === 'mute') __session.setMuted(c.muted);
  else if (c.type === 'interrupt') __session.interrupt();
  else if (c.type === 'text') __session.sendText(c.text);
  else if (c.type === 'resume') __session.handleVisibilityResume();
  else if (c.type === 'stop') { __session.stop(); __session = null; }
};
window.addEventListener('message', function (ev) {
  if (ev.source === window.parent && ev.data && ev.data.acpVoiceCmd) window.__voice(ev.data.acpVoiceCmd);
});
__emit({ type: 'boot' });
`;

export const VOICE_ENGINE_HTML =
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script>' +
  HOST_JS + VOICE_ENGINE_JS + CONTROL_JS +
  '</script></body></html>';
