// Anexos e áudio do chat (equivalente a agent-control-panel/src/pages/chatMedia.jsx):
// leitura de arquivos em base64, um único áudio tocando por vez (resposta falada gerada na ponte via /tts),
// e velocidade compartilhada 1x/1.5x/2x.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File as FsFile } from 'expo-file-system';
import { authHeaders } from '@/lib/api';
import { chatApi, fileUrl } from './bridge';

export const MAX_FILE = 25 * 1024 * 1024;
export const fmtSize = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
export const fmtClock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

export async function readUriBase64(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return uri.split(',')[1] || '';
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  return new FsFile(uri).base64();
}

// ---------- reprodução única (um áudio por vez) ----------
type PlayState = { id: string; loading?: boolean; playing?: boolean; pos?: number; dur?: number } | null;
let player: AudioPlayer | null = null;
let state: PlayState = null;
let rate = 1;
let playSeq = 0;
const subs = new Set<(s: PlayState) => void>();
const notify = () => subs.forEach((fn) => fn(state));
let sub: { remove: () => void } | null = null;

export function usePlayState() {
  const [s, set] = useState<PlayState>(state);
  useEffect(() => { subs.add(set); return () => { subs.delete(set); }; }, []);
  return s;
}
export const getRate = () => rate;
export function cycleRate() {
  rate = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
  try { player?.setPlaybackRate(rate); } catch {}
  notify();
  return rate;
}

export function stopAudio() {
  playSeq += 1;
  try { player?.pause(); } catch {}
  try { sub?.remove(); } catch {}
  try { player?.remove(); } catch {}
  sub = null; player = null; state = null; notify();
}

export async function playUrl(id: string, uri: string) {
  stopAudio();
  const mySeq = ++playSeq;
  state = { id, loading: true }; notify();
  try {
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    if (mySeq !== playSeq) return;
    const p = createAudioPlayer({ uri, headers: authHeaders() });
    if (mySeq !== playSeq) {
      try { p.remove(); } catch {}
      return;
    }
    player = p;
    sub = p.addListener('playbackStatusUpdate', (st: any) => {
      if (player !== p || mySeq !== playSeq) return;
      if (st?.error) { stopAudio(); return; }
      if (st?.didJustFinish) { stopAudio(); return; }
      state = { id, loading: !st.isLoaded, playing: st.playing, pos: st.currentTime, dur: st.duration };
      notify();
    });
    try { p.setPlaybackRate(rate); } catch {}
    p.play();
  } catch (e) {
    if (mySeq === playSeq) {
      state = null;
      notify();
    }
    throw e;
  }
}
export function togglePause() {
  if (!player || !state) return;
  if (state.playing) player.pause(); else player.play();
}
export function seekTo(sec: number) { try { player?.seekTo(sec); } catch {} }

// Ouve a resposta: gera o áudio na ponte (~/bin/falar) na primeira vez.
export async function speak(id: string, chatId: string, file?: string) {
  if (state?.id === id) { stopAudio(); return; }
  stopAudio();
  const mySeq = ++playSeq;
  state = { id, loading: true }; notify();
  try {
    const f = file || (await chatApi.tts(chatId, id)).file;
    if (mySeq !== playSeq || state?.id !== id) return;
    await playUrl(id, fileUrl(f));
  } catch (e: any) {
    if (mySeq === playSeq && state?.id === id) { state = null; notify(); }
    throw e instanceof Error ? e : new Error('Não foi possível gerar o áudio');
  }
}
