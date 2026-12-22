// Endpoints e utilitários puros do Computador ao vivo (equivalente aos bridge.computer* de agent-control-panel/src/api.js).
import { appendTokenQuery, del, get, getBaseUrl, post } from '@/lib/api';

export const enc = encodeURIComponent;

export type ComputerStatus = {
  status?: 'running' | 'stopped' | string;
  control?: 'human' | 'bot' | string;
  currentUrl?: string;
  display?: string;
  cdpUrl?: string;
  needsHuman?: { active?: boolean; reason?: string; bot?: string; botName?: string; chatTitle?: string; since?: any; at?: any; startedAt?: any; createdAt?: any; expiresAt?: any; deadline?: any; timeoutSec?: number; limitSec?: number } | null;
  [k: string]: any;
};
export type Secret = { name: string; label?: string; kind?: string; domain?: string; username?: string; hasTotp?: boolean };
export type Frame = { id: string; label: string; at: string };
export type LocalDevice = { id: string; name: string; online?: boolean; os?: string; cwd?: string; lastSeen?: string };

export const computerApi = {
  status: () => get<ComputerStatus>('/bridge/computer/status'),
  start: (url?: string) => post('/bridge/computer/start', { url: url || '' }),
  stop: () => post('/bridge/computer/stop'),
  control: (mode: 'human' | 'bot') => post('/bridge/computer/control', { mode }),
  resolve: (action: 'done' | 'skip') => post('/bridge/computer/resolve', { action }),
  open: (url: string) => post('/bridge/computer/open', { url }),
  fillLogin: (b: { name: string }) => post('/bridge/computer/fill-login', b),
  timeline: () => get<Frame[]>('/bridge/computer/timeline'),
  captureTimeline: (label?: string) => post('/bridge/computer/timeline/capture', { label: label || 'manual' }),
  secrets: () => get<Secret[]>('/bridge/secrets'),
  chats: () => get<any[]>('/bridge/chats'),
  send: (id: string, text: string, files: { name: string; type: string; data: string }[]) =>
    post('/bridge/web/' + id.replace(/^web:/, '') + '/messages', { text, files, transcript: '' }),
  addSkill: (b: any) => post('/bridge/skills', b),
  localDevices: () => get<LocalDevice[]>('/bridge/local-bridge/devices'),
  localPair: (name: string) => post<{ name: string; token: string }>('/bridge/local-bridge/pair', { name }),
  localRevoke: (id: string) => del('/bridge/local-bridge/revoke/' + enc(id)),
  localCall: (b: any) => post('/bridge/local-bridge/call', b),
};

// URLs absolutas (montadas sobre getBaseUrl(), nunca fixas no código).
export const computerUrls = {
  viewer: (viewOnly: boolean) => {
    const wsPath = appendTokenQuery('/api/bridge/computer/ws');
    return getBaseUrl() + '/api/bridge/computer/viewer?viewOnly=' + (viewOnly ? '1' : '0') + '&ws=' + enc(wsPath);
  },
  screenshot: () => getBaseUrl() + '/api/bridge/computer/screenshot?t=' + Date.now(),
  frame: (id: string) => getBaseUrl() + '/api/bridge/computer/timeline/' + enc(id),
  events: () => getBaseUrl() + '/api/bridge/computer/events',
  localAgent: (token: string) => {
    const base = getBaseUrl();
    return base + '/api/bridge/local-bridge/agent.mjs?token=' + enc(token || '') + '&ws=' + enc(base.replace(/^http/i, 'ws') + '/api/local-bridge/ws');
  },
};

// ---------- domínio / cofre ----------
export function extractDomain(rawUrl?: string) {
  if (!rawUrl) return '';
  try {
    const s = String(rawUrl).trim();
    if (!s || s === 'about:blank') return '';
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
    return (u.hostname || '').toLowerCase().replace(/^www\./, '');
  } catch { return ''; }
}

export function secretMatchesDomain(secret: Secret | null | undefined, domain: string) {
  if (!secret || !domain) return false;
  const raw = String(secret.domain || '').trim().toLowerCase();
  if (!raw) return false;
  const sd = extractDomain(raw) || raw.replace(/^www\./, '');
  if (!sd) return false;
  return domain === sd || domain.endsWith('.' + sd) || sd.endsWith('.' + domain);
}

export function formatMmSs(totalSec: number) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function parseTs(v: any) {
  if (!v) return 0;
  if (typeof v === 'number' && Number.isFinite(v)) return v > 1e12 ? v : v * 1000;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : 0;
}

// ---------- cursor do bot ----------
export const CURSOR_PREF_KEY = 'acp_computer_cursor';
export const CURSOR_HIDE_MS = 6000;
export const BADGE_HIDE_MS = 1800;

export function clipText(val: any, max = 28) {
  const s = String(val ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

export function formatCursorBadge(ev: any, fillingLoginLabel: string): { text: string; sensitive: boolean } | null {
  const kind = ev?.kind;
  if (kind === 'type') {
    if (ev.sensitive === true) return { text: '🔒 ••••••', sensitive: true };
    const txt = clipText(ev.text, 28);
    return { text: txt ? `⌨ ${txt}` : '⌨ …', sensitive: false };
  }
  if (kind === 'key') {
    const k = clipText(ev.text || ev.label, 24);
    return k ? { text: `⌘ ${k}`, sensitive: false } : null;
  }
  if (kind === 'scroll') {
    const arrow = (Number(ev.deltaY) || 0) >= 0 ? '↓' : '↑';
    const lbl = clipText(ev.label, 20);
    return { text: lbl ? `${arrow} ${lbl}` : arrow, sensitive: false };
  }
  if (kind === 'navigate') {
    const lbl = clipText(ev.label || ev.text, 32);
    return lbl ? { text: `🌐 ${lbl}`, sensitive: false } : null;
  }
  if (kind === 'fill_login') {
    const lbl = clipText(ev.label, 28) || fillingLoginLabel;
    return { text: `🔐 ${lbl}`, sensitive: true };
  }
  if (kind === 'click' || kind === 'dblclick') {
    const lbl = clipText(ev.label, 28);
    return lbl ? { text: lbl, sensitive: false } : null;
  }
  return null;
}

export type Zoom = { mode: 'fit' | 'scale'; scale: number; fitScale: number; min: number; max: number };
export const DEFAULT_ZOOM: Zoom = { mode: 'fit', scale: 1, fitScale: 1, min: 0.25, max: 4 };
export type PointerMode = 'touch' | 'pan' | 'right';
export type VncState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'legacy';
export type Rect = { left: number; top: number; width: number; height: number };
export type Viewport = { x: number; y: number; w: number; h: number };
export type Cursor = { x: number; y: number; w: number; h: number; kind: string; button: any; botId: string; botName: string; source: string; ts: number };
export type Ripple = { id: number; xNorm: number; yNorm: number; dbl: boolean; right: boolean };

// Textos (bloco pt de src/i18n.jsx, chaves comp.*).
export const T = {
  title: 'Computador do Agente', start: 'Ligar computador', stop: 'Desligar', started: 'Computador ligado', stopped: 'Computador desligado',
  stoppedState: 'Desligado', takeControl: 'Assumir controle', releaseControl: 'Devolver ao bot',
  youHaveControl: 'Você no controle', botHasControl: 'Controle devolvido ao bot', go: 'Abrir', opened: 'URL aberta no Chromium',
  screenshot: 'Print', reconnect: 'Reconectar', needsYou: 'O bot precisa de você na tela', skip: 'Pular',
  resolvedDone: 'Sinalizado como concluído', resolvedSkip: 'Etapa pulada', offTitle: 'Computador em espera',
  offHint: 'O computador inicia sob demanda para economizar memória e mantém logins, cookies e perfil do Chromium salvos entre sessões.',
  profileHint: 'Perfil do navegador persistente (~/.bridge/computer-profile)',
  teach: 'Ensinar tarefa', teachTitle: 'Ensinar tarefa (criar Skill)', teachIntro: 'Demonstre ou descreva os passos feitos na tela para salvar uma skill reutilizável que qualquer bot pode repetir.',
  teachNamePh: 'Ex.: Exportar relatório do CRM', teachGoalPh: 'Quando o bot deve usar esta tarefa?', teachStepsHint: 'Descreva o passo a passo, verificações e quando pedir confirmação.', teachSave: 'Salvar como Skill', taughtSaved: 'Tarefa salva como Skill!',
  cursor: 'Cursor do bot', fillingLogin: 'Preenchendo login', details: 'Detalhes', openUrl: 'Abrir endereço', full: 'Tela cheia',
  skName: 'Nome', skDesc: 'Quando usar', skInstructions: 'Passo a passo / Instruções', cancel: 'Cancelar',
};
