// Modo por turno (reserva): grava com detecção de silêncio pelo metering, envia o áudio para a conversa
// (a ponte transcreve), espera a resposta do bot, toca o TTS da ponte e volta a ouvir.
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioRecorder } from 'expo-audio';
import { authHeaders } from '@/lib/api';
import { chatApi, fileUrl, type Message } from '@/lib/chat/bridge';
import { readUriBase64 } from '@/lib/chat/media';
import type { CallState } from './engineHtml';

const TICK_MS = 100;
const MIN_SPEECH_MS = 300;
const SILENCE_MS = 1100;
const MAX_TURN_MS = 60000;
const IDLE_RESTART_MS = 45000; // sem fala: recomeça a gravação para o arquivo não crescer
const REPLY_TIMEOUT_MS = 180000;

type Opts = {
  chatId: string;
  recorder: AudioRecorder;
  getMessages: () => Message[];
  /** Mensagem de bloqueio (limite do provedor) ou '' se pode enviar. */
  checkBlocked: () => string;
  onState: (s: CallState) => void;
  onLevel: (v: number) => void;
  onHeard: (v: boolean) => void;
  onLine: (role: 'user' | 'assistant', text: string) => void;
  onError: (msg: string) => void;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class ClassicCall {
  private o: Opts;
  private alive = true;
  private muted = false;
  /** Cada turno/escuta novo invalida os anteriores. */
  private seq = 0;
  /** Respostas já tratadas: minimizada, a ligação pode ficar com o histórico do Chat desatualizado. */
  private known = new Set<string>();
  private recording = false;
  /** Enviando, pensando ou falando. */
  private busy = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private player: AudioPlayer | null = null;
  private endPlay: (() => void) | null = null;

  constructor(o: Opts) {
    this.o = o;
  }

  async listen() {
    if (!this.alive || this.muted) return;
    const my = ++this.seq;
    this.stopPlayer();
    await this.stopRec();
    if (my !== this.seq || !this.alive) return;
    const rec = this.o.recorder;
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await rec.prepareToRecordAsync();
      if (my !== this.seq || !this.alive) return;
      rec.record();
      this.recording = true;
    } catch (e: any) {
      if (my !== this.seq || !this.alive) return;
      this.o.onError(e?.message || 'Não foi possível abrir o microfone.');
      this.o.onState('idle');
      return;
    }
    this.o.onHeard(false);
    this.o.onState('listening');

    const t0 = Date.now();
    let floor = -50;
    let speechMs = 0;
    let lastVoice = 0;
    let spoke = false;
    this.timer = setInterval(() => {
      if (my !== this.seq) return;
      const db = rec.getStatus().metering;
      const now = Date.now();
      if (typeof db === 'number' && Number.isFinite(db)) {
        // Piso de ruído: desce rápido, sobe devagar; fala = bem acima do piso.
        floor += (db - floor) * (db < floor ? 0.3 : 0.01);
        const threshold = Math.max(-42, Math.min(-22, floor + 12));
        this.o.onLevel(Math.max(0, Math.min(1, (db + 48) / 40)));
        if (db >= threshold) {
          speechMs += TICK_MS;
          lastVoice = now;
          if (!spoke && speechMs >= MIN_SPEECH_MS) {
            spoke = true;
            this.o.onHeard(true);
          }
        } else if (!spoke) {
          speechMs = Math.max(0, speechMs - TICK_MS / 2); // estalos isolados não contam como fala
        }
      }
      if (spoke && (now - lastVoice >= SILENCE_MS || now - t0 >= MAX_TURN_MS)) this.sendNow();
      else if (!spoke && now - t0 >= IDLE_RESTART_MS) this.listen();
    }, TICK_MS);
  }

  /** Encerra a gravação atual e manda o que foi dito. */
  async sendNow() {
    if (!this.recording) return;
    const my = ++this.seq;
    this.o.onState('sending');
    await this.stopRec();
    if (my !== this.seq || !this.alive) return;
    const uri = this.o.recorder.uri;
    if (!uri) {
      this.o.onError('Gravação vazia.');
      this.next(my);
      return;
    }
    await this.turn(my, '', uri);
  }

  async sendText(text: string) {
    const my = ++this.seq;
    this.stopPlayer();
    await this.stopRec();
    if (my !== this.seq || !this.alive) return;
    this.o.onLine('user', text);
    await this.turn(my, text, '');
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m) {
      // Mudo durante "pensando"/"falando" não cancela a resposta; só não volta a ouvir depois.
      if (this.recording) {
        this.seq++;
        this.stopRec();
        this.o.onState('muted');
      }
    } else if (!this.recording && !this.busy) this.listen();
  }

  /** Corta a fala do bot e volta a ouvir. */
  interrupt() {
    this.muted = false;
    this.listen();
  }

  /** App voltou ao primeiro plano: reabre o microfone se era a vez do usuário. */
  resume() {
    if (this.recording && !this.o.recorder.getStatus().isRecording) this.listen();
  }

  stop() {
    this.alive = false;
    this.seq++;
    this.stopPlayer();
    return this.stopRec();
  }

  private async turn(my: number, text: string, uri: string) {
    const live = () => this.alive && my === this.seq;
    const blocked = this.o.checkBlocked();
    if (blocked) {
      this.o.onError(blocked);
      this.o.onState('idle');
      return;
    }
    this.busy = true;
    try {
      const seen = new Set([...this.known, ...this.o.getMessages().map((m) => m.id)]);
      const files: any[] = [];
      if (uri) {
        const webm = Platform.OS === 'web';
        const data = await readUriBase64(uri);
        if (!live()) return;
        files.push({ name: webm ? 'voz.webm' : 'voz.m4a', type: webm ? 'audio/webm' : 'audio/mp4', data, voice: true });
      }
      await chatApi.send(this.o.chatId, text, files);
      if (!live()) return;
      this.o.onState('thinking');

      const t0 = Date.now();
      let lastPoll = t0;
      let reply: Message | null = null;
      let heard = false;
      const scan = (list: Message[]) => {
        for (const m of list) {
          if (seen.has(m.id)) continue;
          this.known.add(m.id);
          if (m.role === 'user' && m.transcript && !heard && uri) {
            heard = true;
            this.o.onLine('user', m.transcript);
          }
          if (m.role === 'assistant') reply = reply || m;
        }
      };
      while (!reply && Date.now() - t0 < REPLY_TIMEOUT_MS) {
        await sleep(200);
        if (!live()) return;
        scan(this.o.getMessages());
        if (!reply && Date.now() - lastPoll > 3000) {
          const r = await chatApi.messages(this.o.chatId).catch(() => null);
          lastPoll = Date.now();
          if (!live()) return;
          scan(r?.messages || []);
        }
      }
      if (!reply) throw new Error('Tempo esgotado aguardando a resposta do bot.');
      const m = reply as Message;
      const say = String(m.text || '').trim();
      if (say) this.o.onLine('assistant', say);
      if (say && !m.error && !m.stopped) {
        const file = m.tts || (await chatApi.tts(this.o.chatId, m.id)).file;
        if (!live()) return;
        this.o.onState('speaking');
        await this.play(fileUrl(file));
      }
    } catch (e: any) {
      if (live()) this.o.onError(e?.message || 'Erro durante a ligação');
    } finally {
      if (live()) this.busy = false;
    }
    this.next(my);
  }

  private next(my: number) {
    if (!this.alive || my !== this.seq) return;
    if (this.muted) {
      this.o.onState('muted');
      return;
    }
    setTimeout(() => {
      if (my === this.seq) this.listen();
    }, 300);
  }

  private async play(uri: string) {
    // allowsRecording: false volta a sessão para `.playback`: alto-falante e volume cheio, mesmo no silencioso.
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (!this.alive) return;
    await new Promise<void>((resolve, reject) => {
      const p = createAudioPlayer({ uri, headers: authHeaders() });
      this.player = p;
      let started = false;
      const load = setTimeout(() => { if (!started) done(new Error('O áudio da resposta não carregou.')); }, 20000);
      const sub = p.addListener('playbackStatusUpdate', (st) => {
        if (st.playing) started = true;
        if (st.error) done(new Error(st.error));
        else if (st.didJustFinish) done();
      });
      const done = (err?: Error) => {
        if (this.player !== p) return;
        this.player = null;
        this.endPlay = null;
        clearTimeout(load);
        sub.remove();
        try { p.remove(); } catch {}
        if (err) reject(err);
        else resolve();
      };
      this.endPlay = () => done();
      p.play();
    });
  }

  private stopPlayer() {
    this.busy = false;
    try { this.player?.pause(); } catch {}
    this.endPlay?.();
  }

  private async stopRec() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.o.onLevel(0);
    if (!this.recording) return;
    this.recording = false;
    try { await this.o.recorder.stop(); } catch {}
  }
}
