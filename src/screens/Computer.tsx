// Computador ao vivo (porta de agent-control-panel/src/pages/Computer.jsx).
// A tela remota (noVNC) roda numa WebView apontando para /api/bridge/computer/viewer — a mesma página do iframe
// do painel web — e a ponte postMessage do contrato onda2 §3 é feita via injectJavaScript/onMessage
// (ver src/lib/computer/viewerBridge.ts). Eventos do bot (cursor, estado, need-human) chegam pelo SSE
// /api/bridge/computer/events.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { GroupedList, GroupedRow } from '@/components/ui';
import { useInTab } from '@/components/TabScreenWrap';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { ErrorLine, Sheet, SmallBtn, ToastHost, confirmAsk, haptic, iconToSf, kitStyles, useOpsStyles, useToast, type IconName } from '@/components/ops/kit';
import {
  BADGE_HIDE_MS, CURSOR_HIDE_MS, CURSOR_PREF_KEY, DEFAULT_ZOOM, T, computerApi, computerUrls, extractDomain, formatCursorBadge, parseTs, secretMatchesDomain,
  type ComputerStatus, type Cursor, type Frame, type PointerMode, type Rect, type Ripple, type Secret, type Viewport, type VncState, type Zoom,
} from '@/lib/computer/api';
import { useComputerEvents } from '@/lib/computer/useComputerEvents';
import ComputerViewer, { type ViewerHandle } from '@/components/computer/ComputerViewer';
import BotCursorOverlay from '@/components/computer/BotCursorOverlay';
import NeedHumanBanner, { type NeedInfo } from '@/components/computer/NeedHumanBanner';
import { Dot, RemoteKeyboardBar, StreamPill, VaultList, ZoomPointerControls, useFeedback } from '@/components/computer/controls';
import { AnnotateModal, DetailsCard, EmptyOff, ImageViewer, LocalBridgePanel, MoreSheet, TeachSheet, TimelineSheet, frameTitle } from '@/components/computer/sheets';

export default function ComputerScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

type SheetKind = null | 'vault' | 'more' | 'timeline' | 'bridge';

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const s = useMemo(() => makeStyles(t), [t]);
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const inTab = useInTab();
  const { width: winW, height: winH } = useWindowDimensions();
  const st = useLoad(() => computerApi.status(), [], 5000);
  const tl = useLoad(() => computerApi.timeline(), [], 15000);
  const secs = useLoad(() => computerApi.secrets(), []);
  const loginSecrets = useMemo<Secret[]>(() => (secs.data || []).filter((x) => x.kind === 'login' || x.username || x.domain), [secs.data]);
  const [busy, run] = useAction(toast);

  const [liveState, setLiveState] = useState<Partial<ComputerStatus> | null>(null);
  const [url, setUrl] = useState('');
  const [viewerKey, setViewerKey] = useState(0);
  const [teaching, setTeaching] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [image, setImage] = useState<{ uri: string; title: string } | null>(null);
  // Contagem para a linha "Local Bridge" (o painel completo só monta dentro da folha).
  const lb = useLoad(() => computerApi.localDevices(), [], 30000);
  const [lbLive, setLbStats] = useState<{ total: number; online: number } | null>(null);
  const lbStats = lbLive || { total: (lb.data || []).length, online: (lb.data || []).filter((x) => x.online).length };
  const [fs, setFs] = useState(false);
  const [hudOpen, setHudOpen] = useState(true);
  const [hudPinned, setHudPinned] = useState(false);
  const [kbdOpen, setKbdOpen] = useState(false);
  const [kbdFeedback, flashKbdFeedback] = useFeedback();
  const [needFilled, setNeedFilled] = useState(false);
  const [needTick, setNeedTick] = useState(() => Date.now());
  const [needLocalStart, setNeedLocalStart] = useState(0);
  const [cursorEnabled, setCursorEnabled] = useState(true);
  const [canvasRect, setCanvasRect] = useState<Rect | null>(null);
  const [fbSize, setFbSize] = useState({ w: 1280, h: 800 });
  const [viewportRect, setViewportRect] = useState<Viewport | null>(null);
  const [vncState, setVncState] = useState<VncState>('connecting');
  const [vncAttempt, setVncAttempt] = useState(1);
  const [zoomState, setZoomState] = useState<Zoom>(DEFAULT_ZOOM);
  const [pointerMode, setPointerMode] = useState<PointerMode>('touch');
  const [zoomSupported, setZoomSupported] = useState(false);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [cursorBadge, setCursorBadge] = useState<{ text: string; sensitive: boolean } | null>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const viewerRef = useRef<ViewerHandle>(null);
  const msgSeqRef = useRef(0);
  const pendingClipRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const hudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vncDiscTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vncLegacyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vncReconnectFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vncProtocolSeenRef = useRef(false);
  const fbSizeRef = useRef(fbSize);
  const cursorRef = useRef(cursor);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rippleTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const rippleSeqRef = useRef(0);
  const toastRef = useRef(toast);
  const sheetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fbSizeRef.current = fbSize;
    cursorRef.current = cursor;
    toastRef.current = toast;
  });

  useEffect(
    () => () => {
      if (sheetTimerRef.current) clearTimeout(sheetTimerRef.current);
    },
    [],
  );

  const openAfterClose = useCallback((fn: () => void) => {
    if (sheetTimerRef.current) clearTimeout(sheetTimerRef.current);
    sheetTimerRef.current = setTimeout(() => {
      sheetTimerRef.current = null;
      fn();
    }, 300);
  }, []);

  useEffect(() => { AsyncStorage.getItem(CURSOR_PREF_KEY).then((v) => { if (v === '0') setCursorEnabled(false); }).catch(() => {}); }, []);
  const [prevStData, setPrevStData] = useState(st.data);
  if (st.data !== prevStData) {
    setPrevStData(st.data);
    if (liveState !== null) setLiveState(null);
  }

  const d: ComputerStatus | null = st.data || liveState ? { ...(st.data || {}), ...(liveState || {}) } : null;
  const running = d?.status === 'running';
  const human = d?.control === 'human';
  const needs = Boolean(d?.needsHuman?.active);

  // ---------- cursor do bot ----------
  const clearCursorVisuals = useCallback(() => {
    if (hideTimerRef.current) { clearTimeout(hideTimerRef.current); hideTimerRef.current = null; }
    if (badgeTimerRef.current) { clearTimeout(badgeTimerRef.current); badgeTimerRef.current = null; }
    for (const tm of rippleTimersRef.current) clearTimeout(tm);
    rippleTimersRef.current.clear();
    setCursor(null); setCursorBadge(null); setRipples([]);
  }, []);

  const toggleCursor = useCallback(() => {
    setCursorEnabled((prev) => {
      const next = !prev;
      AsyncStorage.setItem(CURSOR_PREF_KEY, next ? '1' : '0').catch(() => {});
      return next;
    });
  }, []);

  // ---------- ponte com o viewer ----------
  const postViewer = useCallback((msg: any) => viewerRef.current?.post(msg) ?? false, []);

  const clearVncTimers = useCallback(() => {
    for (const r of [vncDiscTimerRef, vncLegacyTimerRef, vncReconnectFallbackRef]) { if (r.current) { clearTimeout(r.current); r.current = null; } }
  }, []);
  const requestCanvasRect = useCallback(() => { postViewer({ type: 'computer-rect-request' }); }, [postViewer]);
  const requestViewState = useCallback(() => { postViewer({ type: 'computer-state-request' }); }, [postViewer]);

  const zoomViewer = useCallback((action: 'fit' | '100' | 'in' | 'out') => {
    haptic('select');
    if (action === 'fit') setZoomState((z) => ({ ...z, mode: 'fit' }));
    if (action === '100') setZoomState((z) => ({ ...z, mode: 'scale', scale: 1 }));
    postViewer({ type: 'computer-zoom', action });
  }, [postViewer]);

  const setViewerPointerMode = useCallback((mode: PointerMode) => {
    haptic('select');
    setPointerMode(mode);
    postViewer({ type: 'computer-pointer-mode', mode });
  }, [postViewer]);

  const syncViewerControl = useCallback(() => {
    postViewer({ type: 'viewOnly', value: !human });
    if (human) postViewer({ type: 'computer-focus' });
    postViewer({ type: 'computer-rect-request' });
    postViewer({ type: 'computer-state-request' });
  }, [human, postViewer]);

  const onViewerLoad = useCallback(() => {
    syncViewerControl();
    if (vncLegacyTimerRef.current) clearTimeout(vncLegacyTimerRef.current);
    // Viewer antigo que não emite os eventos novos: esconde o skeleton após 2,2 s.
    vncLegacyTimerRef.current = setTimeout(() => {
      vncLegacyTimerRef.current = null;
      if (!vncProtocolSeenRef.current) setVncState((cur) => (cur === 'connecting' ? 'legacy' : cur));
    }, 2200);
  }, [syncViewerControl]);

  const reconnectViewer = useCallback(() => {
    clearVncTimers();
    setVncState('reconnecting');
    const sent = postViewer({ type: 'computer-reconnect' });
    if (!sent || !vncProtocolSeenRef.current) { setViewerKey((k) => k + 1); return; }
    vncReconnectFallbackRef.current = setTimeout(() => { vncReconnectFallbackRef.current = null; setViewerKey((k) => k + 1); }, 1800);
  }, [clearVncTimers, postViewer]);

  useEffect(() => { syncViewerControl(); }, [syncViewerControl]);

  const [prevViewerRunKey, setPrevViewerRunKey] = useState(`${running ? 1 : 0}|${viewerKey}`);
  const viewerRunKey = `${running ? 1 : 0}|${viewerKey}`;
  if (viewerRunKey !== prevViewerRunKey) {
    setPrevViewerRunKey(viewerRunKey);
    if (!running) {
      setCanvasRect(null);
      setViewportRect(null);
    }
    setVncState('connecting');
    setVncAttempt(1);
    setZoomState(DEFAULT_ZOOM);
    setPointerMode('touch');
    setZoomSupported(false);
  }

  useEffect(() => {
    if (!running) clearVncTimers();
    vncProtocolSeenRef.current = false;
  }, [running, viewerKey, clearVncTimers]);

  useEffect(() => () => clearVncTimers(), [clearVncTimers]);

  useEffect(() => {
    if (human || !running || !cursorEnabled) {
      const raf = requestAnimationFrame(() => clearCursorVisuals());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [human, running, cursorEnabled, clearCursorVisuals]);

  const [prevKbdAllow, setPrevKbdAllow] = useState(human && running);
  if ((human && running) !== prevKbdAllow) {
    setPrevKbdAllow(human && running);
    if (!(human && running) && kbdOpen) setKbdOpen(false);
  }

  useEffect(() => () => {
    clearCursorVisuals();
    for (const tm of pendingClipRef.current.values()) clearTimeout(tm);
    pendingClipRef.current.clear();
  }, [clearCursorVisuals]);

  const readSize = (o: any) => (o && Number(o.w) > 0 && Number(o.h) > 0 ? { w: Number(o.w), h: Number(o.h) } : null);
  const readViewport = (v: any): Viewport | null => (v && Number(v.w) > 0 && Number(v.h) > 0 ? { x: Number(v.x) || 0, y: Number(v.y) || 0, w: Number(v.w), h: Number(v.h) } : null);

  const onViewerMessage = useCallback((msg: any) => {
    const say = toastRef.current;
    switch (msg.type) {
      case 'computer-connecting': {
        vncProtocolSeenRef.current = true;
        clearVncTimers();
        const att = Number(msg.attempt) || 1;
        setVncAttempt(att);
        setVncState(msg.reconnect || att > 1 ? 'reconnecting' : 'connecting');
        return;
      }
      case 'computer-connected': {
        vncProtocolSeenRef.current = true;
        clearVncTimers();
        const fb = readSize(msg.fb); if (fb) setFbSize(fb);
        setVncState('connected');
        requestCanvasRect(); requestViewState();
        return;
      }
      case 'computer-disconnected': {
        vncProtocolSeenRef.current = true;
        clearVncTimers();
        const att = Number(msg.attempt) || 1;
        setVncAttempt(att);
        const waitMs = Math.max(1200, Math.min(2600, Number(msg.reconnectInMs) ? Number(msg.reconnectInMs) + 400 : 2500));
        setVncState('reconnecting');
        vncDiscTimerRef.current = setTimeout(() => { vncDiscTimerRef.current = null; setVncState('disconnected'); }, waitMs);
        return;
      }
      case 'computer-view-state': {
        vncProtocolSeenRef.current = true;
        if (vncLegacyTimerRef.current) { clearTimeout(vncLegacyTimerRef.current); vncLegacyTimerRef.current = null; }
        const fb = readSize(msg.fb); if (fb) setFbSize(fb);
        const vp = readViewport(msg.viewport); if (vp) setViewportRect(vp);
        if (msg.zoom && typeof msg.zoom === 'object') {
          setZoomSupported(true);
          setZoomState((prev) => ({
            mode: msg.zoom.mode === 'scale' ? 'scale' : 'fit',
            scale: Number(msg.zoom.scale) > 0 ? Number(msg.zoom.scale) : prev.scale,
            fitScale: Number(msg.zoom.fitScale) > 0 ? Number(msg.zoom.fitScale) : prev.fitScale,
            min: Number(msg.zoom.min) > 0 ? Number(msg.zoom.min) : prev.min,
            max: Number(msg.zoom.max) > 0 ? Number(msg.zoom.max) : prev.max,
          }));
        }
        if (msg.pointerMode === 'touch' || msg.pointerMode === 'pan' || msg.pointerMode === 'right') setPointerMode(msg.pointerMode);
        const att = Number(msg.attempt) || 1;
        setVncAttempt(att);
        if (msg.connected) { clearVncTimers(); setVncState('connected'); }
        else if (msg.connecting) setVncState(att > 1 ? 'reconnecting' : 'connecting');
        else setVncState('disconnected');
        return;
      }
      case 'computer-key-ack': {
        if (msg.ok === false) {
          const err = msg.error === 'readonly' ? 'Assuma o controle para enviar teclas' : `Tecla não aceita (${msg.error || 'erro'})`;
          flashKbdFeedback(err); say(err, 'err');
        } else flashKbdFeedback(`Enviado: ${msg.combo || msg.key || 'tecla'}`);
        return;
      }
      case 'computer-clipboard-ack': {
        if (msg.id && pendingClipRef.current.has(msg.id)) { clearTimeout(pendingClipRef.current.get(msg.id)!); pendingClipRef.current.delete(msg.id); }
        if (msg.ok) {
          flashKbdFeedback(msg.pasted ? `Colado (${msg.chars || 0} car.)` : `Enviado (${msg.chars || 0} car.)`);
          say(msg.pasted ? 'Texto colado no navegador remoto' : 'Texto enviado ao navegador remoto');
        } else {
          const errMap: Record<string, string> = {
            too_long: `Texto muito grande (máx. ${msg.max || 20000} caracteres)`,
            empty: 'Área de transferência vazia',
            readonly: 'Assuma o controle para colar',
            disconnected: 'Viewer VNC desconectado',
          };
          const err = errMap[msg.error] || 'Não foi possível colar no navegador remoto';
          flashKbdFeedback(err); say(err, 'err');
        }
        return;
      }
      case 'computer-pointer-ack': {
        if (msg.ok && msg.action === 'right-click') {
          haptic('light');
          say('Clique direito enviado');
          setPointerMode((cur) => (cur === 'right' ? 'touch' : cur));
        }
        return;
      }
      case 'computer-canvas-rect': {
        const fb = readSize(msg.fb); if (fb) setFbSize(fb);
        setViewportRect(readViewport(msg.viewport));
        if (msg.connected === true) { vncProtocolSeenRef.current = true; clearVncTimers(); setVncState('connected'); }
        else if (msg.connected === false) { vncProtocolSeenRef.current = true; if (!vncDiscTimerRef.current) setVncState('disconnected'); }
        const r = msg.rect;
        setCanvasRect(r && Number(r.width) > 0 && Number(r.height) > 0
          ? { left: Number(r.left) || 0, top: Number(r.top) || 0, width: Number(r.width), height: Number(r.height) } : null);
        return;
      }
      default:
    }
  }, [clearVncTimers, requestCanvasRect, requestViewState, flashKbdFeedback]);

  // ---------- SSE (estado ao vivo + cursor) ----------
  const applyCursorEvent = useCallback((ev: any, { skipRipple = false } = {}) => {
    if (!ev || typeof ev !== 'object') return;
    if (ev.kind === 'hide') { clearCursorVisuals(); return; }
    const refW = Number(ev.w) > 0 ? Number(ev.w) : (fbSizeRef.current.w || 1280);
    const refH = Number(ev.h) > 0 ? Number(ev.h) : (fbSizeRef.current.h || 800);
    const hasCoords = typeof ev.x === 'number' && Number.isFinite(ev.x) && typeof ev.y === 'number' && Number.isFinite(ev.y);
    const prev = cursorRef.current;
    const x = hasCoords ? ev.x : (prev ? prev.x : refW / 2);
    const y = hasCoords ? ev.y : (prev ? prev.y : refH / 2);
    setCursor({ x, y, w: refW, h: refH, kind: ev.kind || 'move', button: ev.button || 'left', botId: ev.botId || prev?.botId || '', botName: ev.botName || prev?.botName || '', source: ev.source || '', ts: ev.ts || Date.now() });
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => { hideTimerRef.current = null; setCursor(null); setCursorBadge(null); }, CURSOR_HIDE_MS);
    if (!skipRipple && (ev.kind === 'click' || ev.kind === 'dblclick')) {
      const id = ++rippleSeqRef.current;
      const dbl = ev.kind === 'dblclick';
      const right = ev.button === 'right' || ev.button === 2;
      setRipples((list) => [...list.slice(-7), { id, xNorm: Math.max(0, Math.min(1, x / refW)), yNorm: Math.max(0, Math.min(1, y / refH)), dbl, right }]);
      const tm = setTimeout(() => { rippleTimersRef.current.delete(tm); setRipples((list) => list.filter((r) => r.id !== id)); }, dbl ? 680 : 480);
      rippleTimersRef.current.add(tm);
    }
    const nextBadge = formatCursorBadge(ev, T.fillingLogin);
    if (nextBadge) {
      setCursorBadge(nextBadge);
      if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
      badgeTimerRef.current = setTimeout(() => { badgeTimerRef.current = null; setCursorBadge(null); }, BADGE_HIDE_MS);
    }
  }, [clearCursorVisuals]);

  const sseState = useComputerEvents((ev) => {
    if (ev.type === 'hello') {
      const sz = readSize(ev.screen); if (sz) setFbSize(sz);
      setLiveState((prev) => {
        const next: any = { ...(prev || {}) };
        if (ev.status !== undefined) next.status = ev.status;
        if (ev.control !== undefined) next.control = ev.control;
        return Object.keys(next).length ? next : prev;
      });
      if (ev.lastCursor && ev.lastCursor.kind !== 'hide') {
        const fresh = typeof ev.lastCursor.ts !== 'number' || (Date.now() - ev.lastCursor.ts) < CURSOR_HIDE_MS;
        if (fresh && ev.control !== 'human' && ev.status === 'running') applyCursorEvent(ev.lastCursor, { skipRipple: true });
      }
    } else if (ev.type === 'computer_state') {
      setLiveState((prev) => {
        const next: any = { ...(prev || {}) };
        if (ev.status !== undefined) next.status = ev.status;
        if (ev.control !== undefined) next.control = ev.control;
        if (ev.currentUrl !== undefined) next.currentUrl = ev.currentUrl;
        if (ev.needsHuman !== undefined) {
          next.needsHuman = typeof ev.needsHuman === 'boolean' ? { ...(prev?.needsHuman || {}), active: ev.needsHuman } : ev.needsHuman;
        }
        return next;
      });
      if (ev.needsHuman === true || ev.needsHuman?.active) haptic('medium');
      if (ev.control === 'human' || (ev.status !== undefined && ev.status !== 'running')) clearCursorVisuals();
    } else if (ev.type === 'computer_cursor') {
      applyCursorEvent(ev);
    }
  });

  // ---------- teclado remoto ----------
  const toggleRemoteKeyboard = useCallback(() => { if (human && running) setKbdOpen((v) => !v); }, [human, running]);
  const sendRemoteText = useCallback((text: string) => {
    if (!text) return;
    postViewer({ type: 'computer-type', text });
    postViewer({ type: 'computer-focus' });
    flashKbdFeedback(`Digitado (${text.length} car.)`);
  }, [postViewer, flashKbdFeedback]);
  const sendRemoteKey = useCallback((key: string) => {
    haptic('light');
    postViewer({ type: 'computer-key', key, id: 'k' + (++msgSeqRef.current) });
    postViewer({ type: 'computer-focus' });
    flashKbdFeedback(`Tecla ${key}`);
  }, [postViewer, flashKbdFeedback]);
  const sendRemoteCombo = useCallback((combo: string) => {
    haptic('light');
    postViewer({ type: 'computer-shortcut', combo, id: 'c' + (++msgSeqRef.current) });
    postViewer({ type: 'computer-focus' });
    flashKbdFeedback(`Atalho ${combo.toUpperCase()}`);
  }, [postViewer, flashKbdFeedback]);
  const sendRemoteClipboardText = useCallback((val: string) => {
    if (!val) { toast('Nada para colar', 'err'); return false; }
    if (val.length > 20000) { toast('Texto excede o limite de 20.000 caracteres', 'err'); return false; }
    const id = 'cb' + (++msgSeqRef.current);
    // ClientCutText é Latin-1: fora disso digita tecla a tecla (contrato §3.2).
    const payload = /[^\u0000-ÿ]/.test(val) ? { type: 'clipboard', text: val, mode: 'type', id } : { type: 'clipboard', text: val, paste: true, id };
    postViewer(payload);
    postViewer({ type: 'computer-focus' });
    const tm = setTimeout(() => { pendingClipRef.current.delete(id); flashKbdFeedback(`Colado (${val.length} car.)`); toast('Texto colado no navegador remoto'); }, 450);
    pendingClipRef.current.set(id, tm);
    return true;
  }, [postViewer, flashKbdFeedback, toast]);
  const pasteFromClipboard = useCallback(async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (!text) { toast('Área de transferência vazia', 'err'); return false; }
      sendRemoteClipboardText(text);
      return true;
    } catch { return false; }
  }, [sendRemoteClipboardText, toast]);

  // ---------- ações ----------
  const start = async () => {
    const r = await run('start', () => computerApi.start(url.trim()), T.started);
    if (r) { st.reload(); setViewerKey((k) => k + 1); }
  };
  const stop = async () => {
    if (!(await confirmAsk('Desligar o computador?', 'Logins e cookies continuam salvos no perfil do Chromium.', T.stop))) return;
    const r = await run('stop', () => computerApi.stop(), T.stopped);
    if (r) st.reload();
  };
  const toggleControl = async () => {
    const next = human ? 'bot' : 'human';
    haptic('medium');
    const r = await run('ctrl', () => computerApi.control(next));
    if (r) {
      setLiveState((p) => ({ ...(p || {}), control: next }));
      st.reload();
      toast(next === 'human' ? T.youHaveControl : T.botHasControl);
    }
  };
  const openUrl = async () => {
    const u = url.trim();
    if (!u) return;
    const norm = /^https?:\/\//i.test(u) ? u : 'https://' + u;
    const r = await run('open', () => computerApi.open(norm));
    if (r) { setUrl(norm); st.reload(); toast(T.opened); }
  };
  const resolveHuman = async (action: 'done' | 'skip') => {
    const r = await run('res', () => computerApi.resolve(action), action === 'done' ? T.resolvedDone : T.resolvedSkip);
    if (r) st.reload();
  };
  const teach = async () => {
    if (!human) await run('ctrl', () => computerApi.control('human'));
    st.reload();
    setTeaching(true);
  };
  const capture = () => run('cap', () => computerApi.captureTimeline('manual'), 'Frame salvo').then(() => tl.reload());

  const currentDomain = useMemo(() => extractDomain(d?.currentUrl || url), [d?.currentUrl, url]);
  const suggestedSecrets = useMemo(() => (currentDomain ? loginSecrets.filter((x) => secretMatchesDomain(x, currentDomain)) : []), [loginSecrets, currentDomain]);
  const topSuggestedSecret = suggestedSecrets[0] || null;

  const fillFromVault = async (secret: Secret, isSuggested = false) => {
    if (!secret) return;
    if (!isSuggested && currentDomain && secret.domain && !secretMatchesDomain(secret, currentDomain)) {
      const ok = await confirmAsk('Domínio diferente', `A credencial "${secret.label || secret.name}" é de ${secret.domain}, mas a página atual está em ${currentDomain}. Preencher mesmo assim?`, 'Preencher', false);
      if (!ok) return;
    }
    setSheet(null);
    const r = await run('fill', () => computerApi.fillLogin({ name: secret.name }), 'Credenciais preenchidas sem expor a senha');
    if (r) { if (needs) setNeedFilled(true); tl.reload(); }
  };

  // ---------- need-human ----------
  const [prevNeeds, setPrevNeeds] = useState(needs);
  if (needs !== prevNeeds) {
    setPrevNeeds(needs);
    if (!needs) {
      if (needFilled) setNeedFilled(false);
      if (needLocalStart !== 0) setNeedLocalStart(0);
    }
  }
  useEffect(() => {
    if (!needs) return undefined;
    const raf = requestAnimationFrame(() => {
      const now = Date.now();
      setNeedLocalStart((prev) => prev || now);
      setNeedTick(now);
    });
    const id = setInterval(() => setNeedTick(Date.now()), 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [needs]);

  const needInfo = useMemo<NeedInfo | null>(() => {
    if (!needs) return null;
    const nh: any = d?.needsHuman || {};
    const startedAt = parseTs(nh.since || nh.at || nh.startedAt || nh.createdAt) || needLocalStart || needTick;
    const elapsedSec = Math.max(0, Math.floor((needTick - startedAt) / 1000));
    const expiresAt = parseTs(nh.expiresAt || nh.deadline);
    const limitSec = Number(nh.timeoutSec || nh.limitSec || 0) || (expiresAt > startedAt ? Math.round((expiresAt - startedAt) / 1000) : 0);
    const remainingSec = expiresAt > 0 ? Math.max(0, Math.floor((expiresAt - needTick) / 1000)) : (limitSec > 0 ? Math.max(0, limitSec - elapsedSec) : null);
    const progressPct = limitSec > 0 ? Math.min(100, Math.max(0, (elapsedSec / limitSec) * 100)) : null;
    const hasVaultStep = Boolean(topSuggestedSecret);
    const totalSteps = hasVaultStep ? 3 : 2;
    const step = !human ? 1 : (hasVaultStep && !needFilled ? 2 : totalSteps);
    const steps = hasVaultStep ? ['Assumir controle', 'Preencher do Cofre', 'Já fiz, devolver ao bot'] : ['Assumir controle', 'Já fiz, devolver ao bot'];
    return { reason: nh.reason || T.needsYou, bot: nh.bot || nh.botName || '', chatTitle: nh.chatTitle || '', elapsedSec, remainingSec, progressPct, hasVaultStep, totalSteps, step, steps };
  }, [needs, d?.needsHuman, needLocalStart, needTick, topSuggestedSecret, human, needFilled]);

  // ---------- tela cheia + HUD ----------
  const clearHudTimer = useCallback(() => { if (hudTimerRef.current) { clearTimeout(hudTimerRef.current); hudTimerRef.current = null; } }, []);
  const bumpHud = useCallback((ms = 3200) => {
    setHudOpen(true);
    clearHudTimer();
    hudTimerRef.current = setTimeout(() => { hudTimerRef.current = null; setHudOpen(false); }, ms);
  }, [clearHudTimer]);
  useEffect(() => () => clearHudTimer(), [clearHudTimer]);

  const enterFullscreen = useCallback(() => { setSheet(null); setFs(true); bumpHud(); setTimeout(requestCanvasRect, 160); }, [bumpHud, requestCanvasRect]);
  const exitFullscreen = useCallback(() => { clearHudTimer(); setFs(false); setTimeout(requestCanvasRect, 160); }, [clearHudTimer, requestCanvasRect]);
  const fullscreen = () => (fs ? exitFullscreen() : enterFullscreen());

  useEffect(() => {
    if (!fs) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { exitFullscreen(); return true; });
    return () => sub.remove();
  }, [fs, exitFullscreen]);
  if (!running && fs) {
    setFs(false);
  }

  useEffect(() => {
    if (!fs) return;
    if (hudPinned || sheet === 'vault' || needs) {
      clearHudTimer();
    } else if (hudOpen) {
      clearHudTimer();
      hudTimerRef.current = setTimeout(() => {
        hudTimerRef.current = null;
        setHudOpen(false);
      }, 3200);
    }
  }, [fs, hudPinned, sheet, needs]); // eslint-disable-line react-hooks/exhaustive-deps

  // O retângulo do canvas muda quando a WebView muda de tamanho (rotação, tela cheia, teclado).
  useEffect(() => { const t1 = setTimeout(requestCanvasRect, 200); return () => clearTimeout(t1); }, [winW, winH, kbdOpen, requestCanvasRect]);

  const fsTop = inTab ? 6 : insets.top + 6;
  const hudVisible = fs && (hudOpen || hudPinned || sheet === 'vault' || needs);

  const streamStatus = useMemo(() => {
    if (!running) return null;
    if (vncState === 'connected') return { kind: 'ok' as const, label: `Conectado · ${fbSize.w}×${fbSize.h}` };
    if (vncState === 'connecting') return { kind: 'muted' as const, label: 'Conectando…' };
    if (vncState === 'reconnecting') return { kind: 'warn' as const, label: vncAttempt > 1 ? `Reconectando (#${vncAttempt})…` : 'Reconectando…' };
    if (vncState === 'disconnected') return { kind: 'err' as const, label: 'Desconectado' };
    return { kind: 'ok' as const, label: 'Conectado' };
  }, [running, vncState, fbSize.w, fbSize.h, vncAttempt]);

  const frames: Frame[] = tl.data || [];
  const lastFrame = frames[0];
  const isHttps = /^https:\/\//i.test((url || d?.currentUrl || '').trim());
  const refreshing = st.refreshing;
  const onRefresh = () => { st.refresh(); tl.reload(); secs.reload(); lb.reload(); };

  const viewerH = running ? Math.min(winW * (fbSize.h / fbSize.w), winH * 0.58) : 300;

  const keyboardBar = (floating: boolean) => (
    <RemoteKeyboardBar floating={floating} onSendText={sendRemoteText} onSendKey={sendRemoteKey} onSendCombo={sendRemoteCombo}
      onPasteClipboard={pasteFromClipboard} onSendClipboardText={sendRemoteClipboardText} feedback={kbdFeedback} onClose={() => setKbdOpen(false)} />
  );
  const zoomControls = (compact: boolean) => (running && zoomSupported ? (
    <ZoomPointerControls zoom={zoomState} pointerMode={pointerMode} human={human} compact={compact} onZoom={zoomViewer} onPointerMode={setViewerPointerMode} />
  ) : null);
  const needBanner = (compact: boolean) => (needInfo ? (
    <NeedHumanBanner info={needInfo} compact={compact} busy={busy} domain={currentDomain} topSecret={topSuggestedSecret}
      onTake={toggleControl} onFill={(x) => fillFromVault(x, true)} onManual={() => setNeedFilled(true)} onDone={() => resolveHuman('done')} onSkip={() => resolveHuman('skip')} />
  ) : null);

  const who = (
    <View style={[s.who, running ? (human ? s.whoHuman : s.whoBot) : null]}>
      {running ? (human ? <NativeIcon sf="hand.raised.fill" fallback="hand-left" size={13} color={t.warn} /> : <Dot color={t.ok} />) : <Dot color={t.muted} />}
      <Text style={[s.whoText, running && { color: human ? t.warn : t.ok }]} numberOfLines={1}>
        {running ? (human ? T.youHaveControl : 'Bot no controle') : T.stoppedState}
      </Text>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' && !fs ? 90 : 0}>
      <Stack.Screen options={{ headerShown: !fs }} />
      <StatusBar hidden={fs} style={fs || t.isDark ? 'light' : 'dark'} />

      {!fs ? (
        <View style={s.top}>
          <ErrorLine error={st.error} onRetry={() => st.reload()} />
          <View style={kitStyles.row}>
            {who}
            <View style={{ flex: 1 }} />
            {streamStatus ? <StreamPill kind={streamStatus.kind} label={streamStatus.label} /> : currentDomain ? <Text style={ops.muted} numberOfLines={1}>{currentDomain}</Text> : null}
          </View>
          {sseState === 'error' ? (
            <View style={s.sseAlert} accessibilityRole="alert">
              <NativeIcon sf="icloud.slash" fallback="cloud-offline-outline" size={14} color={t.warn} />
              <Text style={{ color: t.warn, fontSize: 12.5, flex: 1 }}>Eventos ao vivo desconectados · reconectando automaticamente…</Text>
            </View>
          ) : null}
          {needBanner(false)}
        </View>
      ) : null}

      {/* A caixa do viewer fica sempre na mesma posição da árvore: entrar/sair da tela cheia não recria a WebView. */}
      <View style={fs ? [StyleSheet.absoluteFill, s.fsBox] : [s.screenBox, { height: viewerH }, human && running && s.screenHuman]}>
        {!d && st.loading ? <ActivityIndicator style={{ flex: 1 }} color={t.accent} />
          : running ? (
            <>
              <ComputerViewer key={viewerKey} ref={viewerRef} onViewerMessage={onViewerMessage} onLoadEnd={onViewerLoad} />
              {vncState === 'connecting' ? (
                <View style={s.skeleton} pointerEvents="none">
                  <GlassSurface style={s.skelCard}>
                    <ActivityIndicator color={t.accent} />
                    <Text style={{ color: t.text, fontWeight: '500' }}>Conectando à tela remota…</Text>
                  </GlassSurface>
                </View>
              ) : null}
              {vncState === 'reconnecting' || vncState === 'disconnected' ? (
                <GlassSurface style={[s.stateBar, { top: fs ? fsTop + 48 : 8, borderColor: vncState === 'disconnected' ? t.danger : t.warn }]}>
                  <Dot color={vncState === 'disconnected' ? t.danger : t.warn} />
                  <Text style={{ color: t.text, fontSize: 12.5, fontWeight: '500', flex: 1 }}>{vncState === 'disconnected' ? 'Conexão VNC perdida' : 'Reconectando à tela remota…'}</Text>
                  <SmallBtn icon="refresh" sf="arrow.clockwise" label="Reconectar" onPress={reconnectViewer} />
                </GlassSurface>
              ) : null}
              <BotCursorOverlay visible={running && !human && cursorEnabled} rect={canvasRect} fb={fbSize} viewport={viewportRect} cursor={cursor} badge={cursorBadge} ripples={ripples} />
              {fs ? (
                <>
                  {!hudVisible ? (
                    <Pressable onPress={() => { glassHaptic.light(); bumpHud(); }} style={[s.fsHandleWrap, { top: fsTop }]} accessibilityLabel="Mostrar controles">
                      <GlassSurface isInteractive style={s.fsHandle}>
                        <Dot color={human ? t.warn : t.ok} />
                        <Text style={{ color: t.text, fontWeight: '700', fontSize: 12.5 }}>{human ? 'Você' : 'Bot'}</Text>
                        <NativeIcon sf="chevron.down" fallback="chevron-down" size={13} color={t.text} weight="semibold" />
                      </GlassSurface>
                    </Pressable>
                  ) : (
                    <View style={[s.hud, { top: fsTop, left: insets.left + 8, right: insets.right + 8 }]}>
                      <GlassSurface style={s.hudCap}>
                        <Dot color={human ? t.warn : t.ok} />
                        <Text style={s.hudLbl} numberOfLines={1}>{human ? T.youHaveControl : 'Bot no controle'}</Text>
                        <View style={{ flex: 1 }} />
                        <SmallBtn icon={human ? 'eye-outline' : 'hand-left-outline'} sf={human ? 'eye' : 'hand.raised'} label={human ? 'Devolver' : 'Assumir'} variant={human ? 'warn' : 'primary'} busy={busy === 'ctrl'} onPress={toggleControl} />
                        <HudIcon icon="keypad-outline" sf="keyboard" label="Teclado remoto" on={kbdOpen} disabled={!human} onPress={toggleRemoteKeyboard} />
                        <HudIcon icon="key-outline" sf="key" label="Cofre" dot={suggestedSecrets.length > 0} onPress={() => setSheet('vault')} />
                        <HudIcon icon="pin-outline" sf={hudPinned ? 'pin.fill' : 'pin'} label={hudPinned ? 'Desafixar HUD' : 'Fixar HUD'} on={hudPinned} onPress={() => setHudPinned((v) => !v)} />
                        <HudIcon icon="contract-outline" sf="arrow.down.right.and.arrow.up.left" label="Sair da tela cheia" onPress={exitFullscreen} />
                        <HudIcon icon="chevron-up" sf="chevron.up" label="Recolher controles" disabled={needs} onPress={() => { setHudPinned(false); clearHudTimer(); setHudOpen(false); }} />
                      </GlassSurface>
                      {zoomControls(true)}
                      {needBanner(true)}
                    </View>
                  )}
                  {kbdOpen && human ? <View style={[s.fsKbd, { bottom: Math.max(insets.bottom, 8), left: insets.left + 8, right: insets.right + 8 }]}>{keyboardBar(true)}</View> : null}
                </>
              ) : null}
            </>
          ) : <EmptyOff busy={busy} onStart={start} />}
      </View>

      {!fs && running && human && kbdOpen ? <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>{keyboardBar(false)}</View> : null}

      {!fs ? (
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: 14, gap: 14, paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.accent} colors={[t.accent]} />}>
          <GlassSurface style={s.mbar}>
            {!running ? (
              <BarBtn icon="play" sf="play.fill" label="Iniciar" primary busy={busy === 'start'} onPress={start} />
            ) : human ? (
              <BarBtn icon="eye-outline" sf="eye" label="Devolver" warn busy={busy === 'ctrl'} onPress={toggleControl} />
            ) : (
              <BarBtn icon="hand-left-outline" sf="hand.raised" label="Assumir" primary busy={busy === 'ctrl'} onPress={toggleControl} />
            )}
            <BarBtn icon="keypad-outline" sf="keyboard" label="Teclado" on={kbdOpen} disabled={!running || !human} onPress={toggleRemoteKeyboard} />
            <BarBtn icon="key-outline" sf="key" label="Cofre" dot={suggestedSecrets.length > 0} disabled={!running} onPress={() => setSheet('vault')} />
            <BarBtn icon="expand-outline" sf="arrow.up.left.and.arrow.down.right" label="Tela cheia" disabled={!running} onPress={fullscreen} />
            <BarBtn icon="ellipsis-horizontal" sf="ellipsis" label="Mais" onPress={() => setSheet('more')} />
          </GlassSurface>

          {zoomControls(true)}

          {running ? (
            <View style={s.urlRow}>
              <NativeIcon sf={isHttps ? 'lock.fill' : 'globe'} fallback={isHttps ? 'lock-closed' : 'globe-outline'} size={15} color={isHttps ? t.ok : t.muted} />
              <TextInput value={url} onChangeText={setUrl} placeholder={d?.currentUrl || 'https://...'} placeholderTextColor={t.muted}
                style={s.urlInput} autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={openUrl} accessibilityLabel={T.openUrl} />
              <SmallBtn label={T.go} variant="primary" busy={busy === 'open'} disabled={!url.trim()} onPress={openUrl} />
            </View>
          ) : null}

          {running && vncState === 'disconnected' ? <SmallBtn icon="refresh" sf="arrow.clockwise" label={T.reconnect} onPress={reconnectViewer} /> : null}

          <GroupedList>
            <GroupedRow
              icon={{ sf: 'clock.fill', fallback: 'time-outline', color: t.indigo }}
              title="Linha do tempo"
              subtitle={`${frames.length} ${frames.length === 1 ? 'frame' : 'frames'}${lastFrame ? ' · último: "' + lastFrame.label + '" há ' + ago(lastFrame.at) : ''}`}
              onPress={() => setSheet('timeline')}
            />
            <GroupedRow
              icon={{ sf: 'laptopcomputer', fallback: 'laptop-outline', color: t.teal }}
              title="Local Bridge"
              subtitle={lbStats.total > 0 ? `${lbStats.online} de ${lbStats.total} online` : 'Conectar seu Mac ou PC pessoal'}
              onPress={() => { setLbStats(null); setSheet('bridge'); }}
            />
          </GroupedList>

          {d ? <DetailsCard display={d.display} cdpUrl={d.cdpUrl} /> : null}
        </ScrollView>
      ) : null}

      {sheet === 'vault' ? (
        <Sheet visible title="Preencher do Cofre" onClose={() => setSheet(null)} full>
          <ErrorLine error={secs.error} onRetry={() => secs.reload()} />
          <VaultList secrets={loginSecrets} currentDomain={currentDomain} busy={busy} onFill={fillFromVault} />
        </Sheet>
      ) : null}
      {sheet === 'more' ? (
        <MoreSheet running={running} cursorEnabled={cursorEnabled} busy={busy} onToggleCursor={toggleCursor}
          onAnnotate={() => { setSheet(null); openAfterClose(() => setAnnotating(true)); }}
          onTeach={() => { setSheet(null); openAfterClose(() => { void teach(); }); }}
          onScreenshot={() => { setSheet(null); openAfterClose(() => setImage({ uri: computerUrls.screenshot(), title: T.screenshot })); }}
          onReconnect={() => { setSheet(null); reconnectViewer(); }}
          onStop={() => { setSheet(null); openAfterClose(() => { void stop(); }); }}
          onStart={() => { setSheet(null); start(); }}
          onClose={() => setSheet(null)} />
      ) : null}
      {sheet === 'timeline' ? (
        <TimelineSheet frames={frames} running={running} busy={busy} onCapture={capture}
          onOpen={(f) => { setSheet(null); openAfterClose(() => setImage({ uri: computerUrls.frame(f.id), title: frameTitle(f) })); }} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === 'bridge' ? (
        <Sheet visible title="Meus Computadores — Local Bridge" onClose={() => setSheet(null)} full>
          <LocalBridgePanel onCount={setLbStats} />
        </Sheet>
      ) : null}

      {teaching ? <TeachSheet currentUrl={d?.currentUrl} onClose={() => setTeaching(false)} /> : null}
      {annotating ? <AnnotateModal currentUrl={d?.currentUrl} onClose={() => setAnnotating(false)} /> : null}
      {image ? <ImageViewer uri={image.uri} title={image.title} onClose={() => setImage(null)} /> : null}
    </KeyboardAvoidingView>
  );
}

function BarBtn({
  icon,
  sf,
  label,
  onPress,
  disabled,
  busy,
  primary,
  warn,
  on,
  dot,
}: {
  icon: IconName;
  sf?: SFSymbol;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  primary?: boolean;
  warn?: boolean;
  on?: boolean;
  dot?: boolean;
}) {
  const t = useTheme();
  const bg = primary ? t.accent : warn ? t.warn : on ? t.accent + '26' : 'transparent';
  const fg = primary || warn ? t.accentText : on ? t.accent : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!on }}
      disabled={disabled || busy}
      onPress={() => {
        glassHaptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        base.barBtn,
        { backgroundColor: bg, opacity: disabled ? 0.38 : pressed ? 0.72 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={18} color={fg} weight="semibold" />
      )}
      <Text style={[base.barLbl, { color: fg }]} numberOfLines={1}>{label}</Text>
      {dot ? <View style={[base.sugDot, { backgroundColor: t.ok, borderColor: t.card }]} /> : null}
    </Pressable>
  );
}

function HudIcon({
  icon,
  sf,
  label,
  onPress,
  on,
  disabled,
  dot,
}: {
  icon: IconName;
  sf?: SFSymbol;
  label: string;
  onPress: () => void;
  on?: boolean;
  disabled?: boolean;
  dot?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      hitSlop={4}
      disabled={disabled}
      onPress={() => {
        glassHaptic.light();
        onPress();
      }}
      style={({ pressed }) => [
        base.hudIcon,
        on && { backgroundColor: t.accent + '2e' },
        { opacity: disabled ? 0.35 : pressed ? 0.65 : 1 },
      ]}
    >
      <NativeIcon sf={sf || iconToSf(icon)} fallback={icon} size={16} color={on ? t.accent : t.text} weight="semibold" />
      {dot ? <View style={[base.sugDot, { top: 3, right: 3, backgroundColor: t.ok, borderColor: t.card }]} /> : null}
    </Pressable>
  );
}

const base = StyleSheet.create({
  barBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 8, borderRadius: 14 },
  barLbl: { fontSize: 11, fontWeight: '600' },
  hudIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  sugDot: { position: 'absolute', top: 5, right: 10, width: 8, height: 8, borderRadius: 4, borderWidth: 1 },
});

const makeStyles = (t: ThemeColors) =>
  StyleSheet.create({
    top: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8, gap: 8 },
    who: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: t.sunken, flexShrink: 1 },
    whoBot: { backgroundColor: t.ok + '1a' },
    whoHuman: { backgroundColor: t.warn + '1f' },
    whoText: { color: t.muted, fontWeight: '600', fontSize: 12.5 },
    sseAlert: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, borderRadius: 14, backgroundColor: t.warn + '16', borderWidth: StyleSheet.hairlineWidth, borderColor: t.warn + '55' },
    screenBox: { backgroundColor: '#000000', overflow: 'hidden', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border },
    screenHuman: { borderColor: t.warn, borderTopWidth: 2, borderBottomWidth: 2 },
    fsBox: { backgroundColor: '#000000', zIndex: 50, elevation: 50 },
    skeleton: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.65)' },
    skelCard: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999 },
    stateBar: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 18, borderWidth: 1, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 },
    fsHandleWrap: { position: 'absolute', alignSelf: 'center' },
    fsHandle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
    hud: { position: 'absolute', gap: 8 },
    hudCap: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingLeft: 14, paddingRight: 6, paddingVertical: 6 },
    hudLbl: { color: t.text, fontWeight: '700', fontSize: 12.5, flexShrink: 1 },
    fsKbd: { position: 'absolute' },
    mbar: { flexDirection: 'row', gap: 4, borderRadius: t.radius, padding: 6 },
    urlRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.card, borderRadius: 16, paddingLeft: 14, paddingRight: 6, paddingVertical: 5, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border },
    urlInput: { flex: 1, color: t.text, fontSize: 15, paddingVertical: 8 },
  });
