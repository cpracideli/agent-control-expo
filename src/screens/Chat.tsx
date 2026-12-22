// Chat — porte nativo de agent-control-panel/src/pages/Chat.jsx.
// Conversas web da ponte com streaming ao vivo (SSE via expo/fetch), markdown, ferramentas/delegações, cartões de
// pergunta/aprovação, anexos (galeria/câmera/arquivos), nota de voz, respostas faladas, seleção de bot/modelo/esforço,
// /auto, @menções e /skills, fork, correção de comportamento, captura (ticket/memória/rascunho), tarefas paralelas,
// checkpoints, projetos, sessões WhatsApp/Telegram vinculadas e limites de provedor.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { theme } from '@/constants/theme';
import { chatApi, eventsUrl, type Bot, type Chat, type Message } from '@/lib/chat/bridge';
import { openSSE } from '@/lib/chat/sse';
import { readUriBase64, speak, stopAudio } from '@/lib/chat/media';
import { channelLabel, chatChannel, isSessionLocked, sessionNotice } from '@/lib/chat/chatChannel';
import { getProviderLimitStatus, isBridgeControlCommand } from '@/lib/chat/providerLimits';
import { Composer, type ComposerHandle, type PendingFile, type VoiceClip } from '@/components/chat/Composer';
import { LiveRun, MessageItem, type Live, type MenuItem, type MsgActions } from '@/components/chat/MessageItem';
import { BotAvatar } from '@/components/chat/parts';
import { Badge, IconBtn, ToastHost, confirmAsk, haptic, useToast } from '@/components/chat/kit';
import {
  ActionMenu, CaptureSheet, ChatListSheet, LimitSheet, ModelPickerSheet, MoveProjectSheet, ParallelTaskSheet, SelectTextSheet,
  TextPromptSheet, UndoSheet, autoModeStatus, modelLabel,
} from '@/components/chat/sheets';

const LAST_CHAT_KEY = 'acp_last_chat';
const VOICE_KEY = 'acp_voice';
const DEFAULT_TITLES = ['Nova conversa', 'Conversa web', 'New conversation'];
const msgCache = new Map<string, { chat: Chat; messages: Message[] }>();

// Polling leve (equivalente ao useLoad do painel com interval).
function usePoll<T>(fn: (() => Promise<T>) | null, deps: unknown[], interval = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const fnRef = useRef(fn); fnRef.current = fn;
  const reload = useCallback(async () => {
    if (!fnRef.current) return;
    setLoading(true);
    try { setData(await fnRef.current()); setError(''); } catch (e: any) { setError(e.message || 'Erro'); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    reload();
    if (!interval) return undefined;
    const x = setInterval(() => { if (AppState.currentState === 'active') reload(); }, interval);
    return () => clearInterval(x);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload, setData };
}

function matchTrace(m: Message, traces: any[]): string {
  if (m.traceId) return m.traceId;
  const ts = m.at ? Date.parse(m.at) : NaN;
  if (!Number.isFinite(ts) || !traces.length) return '';
  let best: any = null, diff = Infinity;
  for (const t of traces) {
    if (!t?.id || !t.endedAt) continue;
    const d = Math.abs(Number(t.endedAt) - ts);
    if (d <= 20000 && d < diff) { best = t; diff = d; }
  }
  if (best) return best.id;
  const ms = Number(m.usage?.ms) || 0;
  if (!ms) return '';
  for (const t of traces) {
    if (!t?.id || !t.startedAt) continue;
    const d = Math.abs(Number(t.startedAt) - (ts - ms));
    if (d <= 25000 && d < diff) { best = t; diff = d; }
  }
  return best?.id || '';
}

export default function ChatScreen() {
  return <ToastHost><ChatInner /></ToastHost>;
}

function ChatInner() {
  const toast = useToast();
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ chat?: string; prefill?: string }>();
  useLayoutEffect(() => { navigation.setOptions({ headerShown: false }); }, [navigation]);

  // ---------- dados ----------
  const chats = usePoll(() => chatApi.chats(), [], 15000);
  const providers = usePoll(() => chatApi.providers(), []);
  const usage = usePoll(() => chatApi.usage(), [], 60000);
  const botsL = usePoll(() => chatApi.bots(), [], 60000);
  const skillsL = usePoll(() => chatApi.skills(), [], 60000);
  const settingsL = usePoll(() => chatApi.settings(), [], 60000);
  const projectsL = usePoll(() => chatApi.projects(), [], 30000);
  const bots = botsL.data || [];
  const botsById = useMemo(() => Object.fromEntries(bots.map((b) => [b.id, b])) as Record<string, Bot>, [bots]);
  const webChats = useMemo(() => (chats.data || []).filter((c) => c.kind === 'web' || !c.kind), [chats.data]);

  const [current, setCurrent] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const currentRef = useRef(current); currentRef.current = current;
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatInfo, setChatInfo] = useState<Chat | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [sending, setSending] = useState(false);
  const [queuedAhead, setQueuedAhead] = useState(0);
  const [voiceMode, setVoiceModeState] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const [atBottom, setAtBottom] = useState(true);

  // UI
  const [showList, setShowList] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [menu, setMenu] = useState<{ title: string; items: MenuItem[] } | null>(null);
  const [renaming, setRenaming] = useState<Chat | null>(null);
  const [correctMsg, setCorrectMsg] = useState<Message | null>(null);
  const [capture, setCapture] = useState<{ kind: 'ticket' | 'memory' | 'draft'; m: Message } | null>(null);
  const [selText, setSelText] = useState('');
  const [taskOpen, setTaskOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const [moveChat, setMoveChat] = useState<Chat | null>(null);
  const [limitModal, setLimitModal] = useState<any>(null);
  const [refreshingLimit, setRefreshingLimit] = useState(false);
  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearch, setMsgSearch] = useState('');
  const [autoBusy, setAutoBusy] = useState(false);
  const [dismissedSug, setDismissedSug] = useState<string | null>(null);

  const tasksL = usePoll(current ? () => chatApi.tasks(current) : null, [current], 8000);
  const runningTasks = (tasksL.data || []).filter((t: any) => t.status === 'running');
  const tracesL = usePoll(current ? () => chatApi.traces(current) : null, [current]);
  const traces = useMemo(() => (Array.isArray(tracesL.data?.traces) ? tracesL.data.traces : Array.isArray(tracesL.data) ? tracesL.data : []), [tracesL.data]);

  // voz e última conversa persistidas
  useEffect(() => {
    (async () => {
      const [last, v] = await Promise.all([AsyncStorage.getItem(LAST_CHAT_KEY), AsyncStorage.getItem(VOICE_KEY)]);
      setVoiceModeState(v === '1');
      if (!params.chat && last) setCurrent(last);
      setRestored(true);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setVoiceMode = (on: boolean) => { AsyncStorage.setItem(VOICE_KEY, on ? '1' : '0'); setVoiceModeState(on); if (!on) stopAudio(); };
  const speakRef = useRef({ voiceMode, lastVoice: false }); speakRef.current.voiceMode = voiceMode;

  // deep link: /chat?chat=ID&prefill=texto (ex.: Skills › Usar no chat)
  useEffect(() => {
    if (params.chat) { const id = String(params.chat); switchChat(id.startsWith('web:') ? id : 'web:' + id); }
    if (params.prefill) setText(String(params.prefill));
  }, [params.chat, params.prefill]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- rascunhos vazios (apaga conversa nova sem mensagens ao sair dela) ----------
  const emptyDrafts = useRef(new Set<string>());
  const discardEmptyDraft = (id: string | null) => {
    if (!id || !emptyDrafts.current.delete(id)) return;
    chatApi.messages(id).then(({ messages: h }) => { if (Array.isArray(h) && !h.length) { msgCache.delete(id); return chatApi.deleteChat(id); } })
      .then(() => chats.reload()).catch(() => {});
  };
  const sendingChat = useRef<string | null>(null);
  const switchChat = (id: string | null) => {
    if (currentRef.current && currentRef.current !== id && sendingChat.current !== currentRef.current) discardEmptyDraft(currentRef.current);
    setCurrent(id);
    if (id) AsyncStorage.setItem(LAST_CHAT_KEY, id);
  };
  const select = (id: string) => { haptic('select'); switchChat(id); setShowList(false); };

  // seleciona a primeira conversa se nenhuma (ou uma apagada) estiver aberta
  useEffect(() => {
    if (!restored || chats.loading || !chats.data) return;
    if (!webChats.length) { if (current) setCurrent(null); return; }
    if (!current || !webChats.some((c) => c.id === current)) {
      if (current && emptyDrafts.current.has(current)) return;
      switchChat(webChats.filter((c) => !c.archived)[0]?.id || webChats[0].id);
    }
  }, [webChats, current, restored, chats.loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- título automático ----------
  const titleReq = useRef(new Set<string>());
  const autoTitle = async (id: string) => {
    if (titleReq.current.has(id)) return;
    titleReq.current.add(id);
    try {
      const { chat, messages: h } = await chatApi.messages(id);
      if (!chat || !DEFAULT_TITLES.includes(chat.title)) return;
      const first = h.find((m) => m.role === 'user' && (m.text || m.transcript));
      if (!first || !chat.provider) return;
      const prompt = ['Crie um título curto e específico para esta conversa, em português.', 'Responda somente com o título, sem aspas nem explicações, com no máximo 7 palavras.', '', String(first.text || first.transcript).slice(0, 3000)].join('\n');
      const r = await chatApi.council(prompt, [chat.provider]);
      const resp = r.synthesis || r.opinions?.find((o: any) => o.provider === chat.provider)?.text || '';
      const title = resp.replace(/^\s*["'`]+|["'`]+\s*$/g, '').replace(/^(título|title)\s*:\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!title) return;
      const latest = await chatApi.messages(id);
      if (!latest.chat || !DEFAULT_TITLES.includes(latest.chat.title)) return;
      const upd = await chatApi.patchChat(id, { title });
      if (currentRef.current === id) setChatInfo(upd);
      chats.reload();
    } catch { /* mantém o título */ }
  };

  // ---------- histórico + eventos ao vivo ----------
  const loadMessages = useCallback(async (id: string) => {
    try {
      const r = await chatApi.messages(id);
      msgCache.set(id, r);
      if (currentRef.current === id) { setMessages(r.messages || []); setChatInfo(r.chat); setLoadErr(''); }
    } catch (e: any) { if (currentRef.current === id) setLoadErr(e.message); }
    finally { if (currentRef.current === id) setLoadingMsgs(false); }
  }, []);
  const markRead = (id: string) => { if (AppState.currentState === 'active') chatApi.patchChat(id, { read: true }).then(() => chats.reload()).catch(() => {}); };

  useEffect(() => {
    if (!current) { setMessages([]); setChatInfo(null); setLive(null); return undefined; }
    const id = current;
    const cached = msgCache.get(id);
    setMessages(cached?.messages || []); setChatInfo(cached?.chat || null);
    setLive(null); setLoadErr(''); setQueuedAhead(0); setMsgSearch(''); setMsgSearchOpen(false); setAtBottom(true);
    setLoadingMsgs(!cached);
    loadMessages(id);
    const sse = openSSE(eventsUrl(id), (ev) => {
      if (currentRef.current !== id) return;
      switch (ev.type) {
        case 'hello':
          loadMessages(id);
          setLive(ev.running ? { started: ev.running.started || Date.now(), texts: [], tools: [], delegations: [], prompts: ev.prompt ? [ev.prompt] : [], phase: 'thinking' } : null);
          break;
        case 'message': {
          setMessages((ms) => (ms.some((m) => m.id === ev.message.id) ? ms : [...ms, ev.message]));
          if (ev.message.role === 'assistant') {
            markRead(id);
            const sp = speakRef.current;
            if (!ev.message.error && !ev.message.stopped && ev.message.text && (sp.voiceMode || sp.lastVoice)) speak(ev.message.id, id, ev.message.tts).catch(() => {});
          }
          break;
        }
        case 'update':
          setMessages((ms) => ms.map((m) => {
            if (m.id !== ev.id) return m;
            const p = ev.patch || {};
            if (p.meta && m.meta) {
              const meta = { ...m.meta, ...p.meta };
              if (p.meta.card && m.meta.card) meta.card = { ...m.meta.card, ...p.meta.card, ...(p.meta.card.done || m.meta.card.done ? { done: { ...(m.meta.card.done || {}), ...(p.meta.card.done || {}) } } : {}) };
              return { ...m, ...p, meta };
            }
            return { ...m, ...p };
          }));
          break;
        case 'start':
          setLive({ started: Date.now(), texts: [], tools: [], delegations: [], prompts: [], provider: ev.provider, bot: ev.bot, phase: 'thinking' });
          setQueuedAhead((q) => Math.max(0, q - 1)); tracesL.reload();
          break;
        case 'init': setLive((l) => l && { ...l, model: ev.model, mcp: ev.mcp }); break;
        case 'text': setLive((l) => l && { ...l, texts: [...l.texts, ev.text], phase: 'writing' }); break;
        case 'tool': setLive((l) => l && { ...l, tools: [...l.tools, { id: ev.id, name: ev.name, input: ev.input, t0: Date.now() }], phase: 'thinking' }); break;
        case 'tool_result': setLive((l) => l && { ...l, tools: l.tools.map((x) => (x.id === ev.id ? { ...x, result: ev.text, isError: ev.isError, ms: x.t0 ? Date.now() - x.t0 : undefined } : x)), phase: 'thinking' }); break;
        case 'delegation': setLive((l) => l && { ...l, delegations: l.delegations.some((d) => d.id === ev.ask.id) ? l.delegations.map((d) => (d.id === ev.ask.id ? ev.ask : d)) : [...l.delegations, ev.ask] }); break;
        case 'prompt':
          setLive((l) => l && { ...l, prompts: l.prompts.some((p) => p.id === ev.prompt.id) ? l.prompts.map((p) => (p.id === ev.prompt.id ? ev.prompt : p)) : [...l.prompts, ev.prompt] });
          haptic('medium'); chats.reload();
          break;
        case 'idle':
          setLive(null); setQueuedAhead(0); chats.reload(); tracesL.reload(); autoTitle(id); markRead(id);
          break;
        default:
      }
    });
    return () => sse.close();
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  // voltar ao app: recarrega histórico e lista
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') { chats.reload(); if (currentRef.current) loadMessages(currentRef.current); }
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- derivados ----------
  const info: Chat | null = (chatInfo && (!chatInfo.id || chatInfo.id === current) ? chatInfo : null) || webChats.find((c) => c.id === current) || null;
  const sessChat = info ? webChats.find((c) => c.id === info.id) || info : null;
  const sessNote = sessionNotice(sessChat);
  const lockHint = isSessionLocked(sessChat) ? `Sessão ao vivo do ${channelLabel(chatChannel(sessChat))}: troque de bot ou reinicie por lá (/bot, /new).` : '';
  const activeBot = botsById[info?.bot || 'default'] || botsById.default || bots.find((b) => b.isDefault) || undefined;
  const activeProject = useMemo(() => {
    const pid = sessChat?.projectId || info?.projectId;
    if (!pid) return null;
    return { ...(sessChat?.project || info?.project || {}), ...((projectsL.data || []).find((p) => p.id === pid) || {}) };
  }, [sessChat, info, projectsL.data]);
  const ml = modelLabel(info, providers.data);
  const autoMode = autoModeStatus(info, activeBot, settingsL.data?.routing);
  const autoOn = autoMode.on && !autoMode.locked;
  const activeLimit = useMemo(() => getProviderLimitStatus(usage.data, info, providers.data, Date.now()), [usage.data, info, providers.data]);
  const unreadOthers = webChats.filter((c) => c.id !== current && !c.archived && (c.unread || c.pendingPrompt)).length;

  const shown = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return q ? messages.filter((m) => (m.text || m.transcript || '').toLowerCase().includes(q)) : messages;
  }, [messages, msgSearch]);
  const retryTexts = useMemo(() => {
    let last: string | null = null;
    const map: Record<string, string | null> = {};
    for (const m of shown) { map[m.id] = m.role === 'assistant' ? last : null; if (m.role === 'user' && m.text) last = m.text; }
    return map;
  }, [shown]);
  const reversed = useMemo(() => [...shown].reverse(), [shown]);
  const lastMsg = !msgSearch && !live && shown.length ? shown[shown.length - 1] : null;
  const suggestions = lastMsg && lastMsg.role === 'assistant' && lastMsg.id !== dismissedSug && Array.isArray(lastMsg.suggestions) ? lastMsg.suggestions : [];

  // ---------- ações ----------
  const newChat = async (projectId = '') => {
    try {
      const c = await chatApi.newWeb(projectId ? { projectId } : {});
      emptyDrafts.current.add(c.id);
      await chats.reload();
      select(c.id);
      setTimeout(() => composer.current?.focus(), 350);
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const send = async (voice?: VoiceClip | null, override?: string) => {
    const msg = (override !== undefined ? override : text).trim();
    const pending = override !== undefined ? [] : files;
    if (!msg && !pending.length && !voice) return false;
    if (voice || !isBridgeControlCommand(msg)) {
      const blocked = getProviderLimitStatus(usage.data, info, providers.data, Date.now());
      if (blocked) { haptic('medium'); setLimitModal(blocked); return false; }
    }
    if (!voice) haptic('light');
    let id = current;
    setSending(true);
    sendingChat.current = id;
    try {
      const payload: any[] = await Promise.all(pending.map(async (f) => ({ name: f.name, type: f.type, data: await readUriBase64(f.uri) })));
      if (voice) payload.push({ name: voice.name, type: voice.type, data: await readUriBase64(voice.uri), voice: true });
      if (!id) {
        const c = await chatApi.newWeb({});
        id = c.id; sendingChat.current = id; emptyDrafts.current.add(c.id); switchChat(c.id);
      }
      if (override === undefined) { setText(''); setFiles([]); }
      speakRef.current.lastVoice = Boolean(voice);
      const r = await chatApi.send(id, msg, payload);
      emptyDrafts.current.delete(id);
      if (r?.injected) toast('📨 Passada para a tarefa em andamento');
      else if (r?.ahead) { setQueuedAhead(r.ahead); toast(`Na fila: ${r.ahead} à frente`); }
      setAtBottom(true);
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
      chats.reload();
      return true;
    } catch (e: any) {
      toast(e.message, 'err');
      if (override === undefined) { setText(msg); setFiles(pending); }
      return false;
    } finally { setSending(false); sendingChat.current = null; }
  };

  const change = async (b: any) => {
    if (!current) return;
    if (lockHint && (b.reset || ('bot' in b && b.bot !== info?.bot))) { toast(lockHint, 'err'); return; }
    const prev = chatInfo;
    if (info && (b.bot || 'provider' in b || 'model' in b || 'effort' in b || 'agyModel' in b || 'agyEffort' in b || 'dsModel' in b)) setChatInfo({ ...info, ...b });
    try { setChatInfo(await chatApi.patchChat(current, b)); chats.reload(); }
    catch (e: any) { setChatInfo(prev); toast(e.message, 'err'); }
  };
  const setAutoLock = async (next: boolean) => {
    if (!info || !current || autoBusy) return;
    const locked = Boolean(info.autoLock || info.tierLock || info.providerLock);
    if (next === locked) return;
    const prev = chatInfo;
    setAutoBusy(true);
    setChatInfo({ ...info, autoLock: next, tierLock: next, providerLock: next });
    try {
      setChatInfo(await chatApi.patchChat(current, { autoLock: next })); chats.reload();
      toast(next ? 'Auto fixo: modelo e provedor travados nesta conversa' : 'Roteamento automático liberado nesta conversa');
    } catch (e: any) { setChatInfo(prev); toast(e.message, 'err'); } finally { setAutoBusy(false); }
  };
  const reset = async () => { await change({ reset: true }); toast('A próxima mensagem começa uma sessão nova (o histórico fica).'); };
  const stop = async () => { if (!current) return; haptic('medium'); try { await chatApi.stopChat(current); } catch (e: any) { toast(e.message, 'err'); } };
  const remove = async (target: Chat | null) => {
    const id = target?.id || current;
    if (!id) return;
    if (!(await confirmAsk('Apagar conversa?', 'Apagar esta conversa e o histórico dela?', 'Apagar'))) return;
    try {
      emptyDrafts.current.delete(id); msgCache.delete(id);
      await chatApi.deleteChat(id);
      if (id === current) setCurrent(null);
      chats.reload();
    } catch (e: any) { toast(e.message, 'err'); }
  };
  const clearAll = async () => {
    if (!webChats.length) return;
    if (!(await confirmAsk('Apagar todas as conversas?', `${webChats.length} conversas e históricos serão apagados.`, 'Apagar'))) return;
    try {
      await Promise.all(webChats.map((c) => chatApi.deleteChat(c.id).catch(() => {})));
      msgCache.clear(); emptyDrafts.current.clear(); AsyncStorage.removeItem(LAST_CHAT_KEY);
      setCurrent(null); setMessages([]); setChatInfo(null); setShowList(false);
      toast('Todas as conversas foram apagadas'); chats.reload();
    } catch (e: any) { toast(e.message, 'err'); }
  };
  const togglePin = async (c: Chat) => { try { await chatApi.patchChat(c.id, { pinned: !c.pinned }); chats.reload(); } catch (e: any) { toast(e.message, 'err'); } };
  const toggleArchive = async (c: Chat) => { try { await chatApi.patchChat(c.id, { archived: !c.archived }); chats.reload(); } catch (e: any) { toast(e.message, 'err'); } };
  const moveToProject = async (c: Chat, pid: string, p: any) => {
    try {
      const upd = await chatApi.patchChat(c.id, { projectId: pid || '' });
      if (c.id === current) setChatInfo(upd);
      chats.reload(); projectsL.reload();
      toast(pid && p ? `Movida para ${p.name}` : 'Conversa desvinculada do projeto');
    } catch (e: any) { toast(e.message, 'err'); }
  };
  const openTraces = (traceId = '') => {
    if (!current) return;
    router.push({ pathname: '/command', params: { tab: 'flow', chat: current, scope: traceId ? 'run' : 'chat', ...(traceId ? { trace: traceId } : {}) } } as any);
  };
  const refreshLimit = async () => {
    setRefreshingLimit(true);
    try {
      const fresh = await chatApi.usage();
      usage.setData(fresh);
      const next = getProviderLimitStatus(fresh, info, providers.data, Date.now());
      if (next) setLimitModal(next); else { setLimitModal(null); toast('Limite liberado: pode enviar'); }
    } catch (e: any) { toast(e.message, 'err'); } finally { setRefreshingLimit(false); }
  };

  const latest = useRef<MsgActions>(null as any);
  latest.current = {
    resend: (t) => { setText(t); composer.current?.focus(); },
    quote: (t) => { const snip = t.trim().split('\n').slice(0, 3).map((l) => '> ' + l).join('\n'); setText((p) => (p ? p + '\n' : '') + snip + '\n\n'); composer.current?.focus(); },
    fork: async (m) => {
      if (!current) return;
      try { const r = await chatApi.forkChat(current, { upToMessageId: m.id }); if (r?.chat?.id) { toast('Conversa ramificada (Fork)'); await chats.reload(); select(r.chat.id); } }
      catch (e: any) { toast(e.message || 'Falha ao ramificar', 'err'); }
    },
    correct: (m) => setCorrectMsg(m),
    retry: (t) => { send(null, t); },
    trace: (tid) => openTraces(tid),
    capture: (kind, m) => setCapture({ kind, m }),
    updateCard: (id, card) => setMessages((ms) => ms.map((x) => (x.id === id ? { ...x, meta: { ...(x.meta || {}), card } } : x))),
    menu: (title, items) => setMenu({ title, items }),
    selectText: (t) => setSelText(t),
  };
  const actions = useMemo<MsgActions>(() => ({
    resend: (t) => latest.current.resend(t), quote: (t) => latest.current.quote(t), fork: (m) => latest.current.fork(m), correct: (m) => latest.current.correct(m),
    retry: (t) => latest.current.retry(t), trace: (t) => latest.current.trace(t), capture: (k, m) => latest.current.capture(k, m),
    updateCard: (i, c) => latest.current.updateCard(i, c), menu: (t, i) => latest.current.menu(t, i), selectText: (t) => latest.current.selectText(t),
  }), []);

  const moreItems: MenuItem[] = [
    info && { icon: 'hardware-chip-outline', label: 'Modelo e esforço', onPress: () => setShowModel(true) },
    info && { icon: 'refresh-circle-outline', label: 'Nova sessão (zera o contexto)', onPress: () => { if (lockHint) toast(lockHint, 'err'); else reset(); } },
    info && { icon: 'pencil-outline', label: 'Renomear', onPress: () => setRenaming(info) },
    { icon: voiceMode ? 'volume-mute-outline' : 'volume-high-outline', label: voiceMode ? 'Desligar modo voz' : 'Modo voz (lê as respostas)', onPress: () => setVoiceMode(!voiceMode) },
    info && { icon: 'search-outline', label: 'Buscar nas mensagens', onPress: () => setMsgSearchOpen(true) },
    info && { icon: 'layers-outline', label: runningTasks.length ? `Nova tarefa paralela (${runningTasks.length} rodando)` : 'Nova tarefa paralela', onPress: () => setTaskOpen(true) },
    info && { icon: 'sparkles-outline', label: 'Conselho multi-modelo (/council)', onPress: () => { setText((p) => (p.startsWith('/council ') ? p : '/council ' + p)); composer.current?.focus(); } },
    info && { icon: 'git-network-outline', label: 'Grafo e waterfall (fluxo)', onPress: () => openTraces('') },
    info && { icon: 'folder-outline', label: activeProject ? `Projeto: ${activeProject.name || ''}` : 'Mover para projeto', onPress: () => setMoveChat(info) },
    { icon: 'arrow-undo-outline', label: 'Checkpoints e desfazer', onPress: () => setUndoOpen(true) },
    { icon: 'desktop-outline', label: 'Abrir Computador ao Vivo', onPress: () => router.push('/computer' as any) },
    info && { icon: 'trash-outline', label: 'Apagar conversa', danger: true, onPress: () => remove(info) },
  ];

  const onListScroll = (e: any) => {
    const b = e.nativeEvent.contentOffset.y < 120;
    if (b !== atBottom) setAtBottom(b);
  };

  // ---------- render ----------
  const header = (
    <View style={[s.header, { paddingTop: insets.top + 6 }]}>
      <View>
        <IconBtn icon="menu" size={24} label="Conversas" onPress={() => setShowList(true)} />
        {unreadOthers ? <View style={s.unreadDot}><Text style={{ color: '#000', fontSize: 10, fontWeight: '800' }}>{unreadOthers > 9 ? '9+' : unreadOthers}</Text></View> : null}
      </View>
      <Pressable style={s.headCenter} onPress={() => info && setShowModel(true)} onLongPress={() => info && setRenaming(info)}>
        <BotAvatar bot={activeBot} size={30} />
        <View style={{ flex: 1 }}>
          <Text style={s.headTitle} numberOfLines={1}>{info?.title || 'Chat'}</Text>
          <Text style={s.headSub} numberOfLines={1}>
            {activeBot?.name || 'Agent'}{activeProject?.name ? ' · 📁 ' + activeProject.name : ''}{live ? ' · trabalhando…' : ''}
          </Text>
        </View>
      </Pressable>
      <IconBtn icon="create-outline" size={22} label="Nova conversa" onPress={() => newChat()} />
      <IconBtn icon="ellipsis-horizontal-circle-outline" size={24} label="Mais" onPress={() => setShowMore(true)} />
    </View>
  );

  const listHeader = (
    <View style={{ gap: 8, paddingTop: 4 }}>
      {live ? (
        <LiveRun live={live} bot={botsById[live.bot || info?.bot || 'default'] || activeBot} botsById={botsById} onStop={stop}
          onTrace={() => { const r = traces.find((t: any) => t.status === 'running'); openTraces(r?.id || ''); }}
          onPromptAnswered={(u) => setLive((l) => l && { ...l, prompts: l.prompts.map((p) => (p.id === u.id ? u : p)) })} />
      ) : null}
      {suggestions.length ? (
        <View style={s.sugWrap}>
          {suggestions.map((sg, i) => (
            <Pressable key={(sg.label || '') + i} disabled={sending} style={({ pressed }) => [s.sug, pressed && { opacity: 0.7 }]}
              onPress={async () => { const ok = await send(null, (sg as any).text || sg.prompt || sg.label); if (ok && lastMsg) setDismissedSug(lastMsg.id); }}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>{sg.label}</Text>
              {sg.description ? <Text style={s.muted}>{sg.description}</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  const emptyState = (
    <View style={s.empty}>
      {loadingMsgs ? <ActivityIndicator color={theme.accent} /> : (
        <>
          {activeProject ? <Text style={{ fontSize: 48 }}>{activeProject.emoji || '📁'}</Text> : <BotAvatar bot={activeBot} size={64} />}
          <Text style={s.emptyTitle}>{activeProject?.name || 'Fale com o agente'}</Text>
          <Text style={[s.muted, { textAlign: 'center', fontSize: 14 }]}>
            {activeProject ? (activeProject.description || activeProject.repo?.fullName || 'Conversa vinculada ao projeto.') : 'Mesmo agente do WhatsApp, com as mesmas ferramentas, MCPs e memória. As respostas aparecem aqui ao vivo.'}
          </Text>
          <View style={{ gap: 8, alignSelf: 'stretch', marginTop: 8 }}>
            {(activeProject
              ? ['Explique a estrutura deste projeto', 'Verifique git status e pendências locais', 'Revise os arquivos principais e sugira melhorias']
              : ['Quais MCPs você tem disponíveis agora?', 'Liste meus agendamentos', 'Quanto espaço em disco o container está usando?']
            ).map((sg) => (
              <Pressable key={sg} style={({ pressed }) => [s.sug, pressed && { opacity: 0.7 }]} onPress={() => { setText(sg); composer.current?.focus(); }}>
                <Text style={{ color: theme.text }}>{sg}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );

  return (
    <View style={s.root}>
      {header}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {msgSearchOpen ? (
          <View style={s.searchBar}>
            <Ionicons name="search" size={15} color={theme.muted} />
            <TextInput autoFocus value={msgSearch} onChangeText={setMsgSearch} placeholder="Buscar nesta conversa" placeholderTextColor={theme.muted} style={{ flex: 1, color: theme.text, paddingVertical: 8 }} />
            <IconBtn icon="close" label="Fechar busca" onPress={() => { setMsgSearchOpen(false); setMsgSearch(''); }} />
          </View>
        ) : null}
        {runningTasks.length ? (
          <View style={s.tasks}>
            <Ionicons name="layers-outline" size={14} color={theme.accent} />
            {runningTasks.map((t: any) => (
              <View key={t.id} style={s.taskChip}>
                <ActivityIndicator size="small" color={theme.accent} />
                <Text style={{ color: theme.text, fontSize: 12, maxWidth: 160 }} numberOfLines={1}>{t.title}</Text>
                <Pressable hitSlop={8} onPress={() => chatApi.stopTask(t.id).then(() => tasksL.reload()).catch((e) => toast(e.message, 'err'))}><Ionicons name="close" size={14} color={theme.muted} /></Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {loadErr ? <Text style={s.err}>{loadErr}</Text> : null}
        {!messages.length && !live ? emptyState : (
          <FlatList
            ref={listRef}
            data={reversed}
            inverted
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => (
              <MessageItem m={item} chatId={current || ''} bot={botsById[item.bot || info?.bot || 'default'] || activeBot} botsById={botsById}
                traceId={item.role === 'assistant' ? matchTrace(item, traces) : ''} retryText={retryTexts[item.id] ?? null} actions={actions} />
            )}
            ListHeaderComponent={listHeader}
            ListFooterComponent={msgSearch && !shown.length ? <Text style={[s.muted, { textAlign: "center", marginVertical: 24 }]}>Nada encontrado.</Text> : undefined}
            contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8 }}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            onScroll={onListScroll}
            scrollEventThrottle={64}
            initialNumToRender={14}
            maxToRenderPerBatch={10}
            windowSize={11}
            removeClippedSubviews={Platform.OS === 'android'}
          />
        )}
        {!atBottom ? (
          <Pressable style={s.toBottom} onPress={() => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); setAtBottom(true); }} accessibilityLabel="Ir para o fim">
            <Ionicons name="arrow-down" size={20} color={theme.text} />
          </Pressable>
        ) : null}
        <View style={{ paddingBottom: 6 }}>
          {queuedAhead > 0 ? <View style={{ alignItems: 'center' }}><Badge kind="warn">{queuedAhead} na fila aguardando</Badge></View> : null}
          {sessNote ? (
            <View style={[s.sessNote, sessNote.live && { borderColor: theme.ok + '88' }]}>
              <Ionicons name={sessNote.channel === 'whatsapp' ? 'logo-whatsapp' : 'paper-plane'} size={14} color={sessNote.channel === 'whatsapp' ? '#25d366' : '#2aabee'} />
              <Text style={[s.muted, { flex: 1 }]}>
                {sessNote.live ? `Sessão ao vivo do ${channelLabel(sessNote.channel)}: o que você enviar aqui entra na mesma conversa.` : `Histórico arquivado do ${channelLabel(sessNote.channel)}.`}
              </Text>
            </View>
          ) : null}
          {activeLimit ? (
            <Pressable style={[s.sessNote, { borderColor: theme.danger + '88' }]} onPress={() => setLimitModal(activeLimit)}>
              <Ionicons name="warning-outline" size={14} color={theme.danger} />
              <Text style={[s.muted, { flex: 1, color: theme.danger }]}>Limite de uso do provedor atingido. Toque para detalhes.</Text>
            </Pressable>
          ) : null}
          <Composer ref={composer} text={text} setText={setText} files={files} setFiles={setFiles}
            onSend={() => { send(); }} onSendVoice={(v) => { send(v); }} onStop={stop}
            sending={sending} running={Boolean(live)} bots={bots} skills={skillsL.data || []}
            model={ml} autoOn={autoOn} limited={Boolean(activeLimit)} onModel={() => setShowModel(true)} />
        </View>
      </KeyboardAvoidingView>

      <ChatListSheet visible={showList} onClose={() => setShowList(false)} chats={webChats} current={current} bots={botsById} projects={projectsL.data || []}
        loading={chats.loading} onRefresh={chats.reload} onSelect={select} onNew={(pid) => { setShowList(false); newChat(pid || ''); }}
        onRename={(c) => { setShowList(false); setTimeout(() => setRenaming(c), 300); }} onDelete={remove} onTogglePin={togglePin} onToggleArchive={toggleArchive}
        onMove={(c) => { setShowList(false); setTimeout(() => setMoveChat(c), 300); }} onClearAll={clearAll} />
      <ModelPickerSheet visible={showModel} chat={info} providers={providers.data} usage={usage.data} bots={bots} onChange={change} onClose={() => setShowModel(false)}
        autoMode={autoMode} onAutoMode={setAutoLock} autoBusy={autoBusy} lockHint={lockHint} />
      <ActionMenu visible={showMore} title={info?.title || 'Conversa'} items={moreItems} onClose={() => setShowMore(false)} />
      <ActionMenu visible={Boolean(menu)} title={menu?.title} items={menu?.items || []} onClose={() => setMenu(null)} />
      <TextPromptSheet visible={Boolean(renaming)} title="Renomear conversa" label="Título" initial={renaming?.title || ''} onClose={() => setRenaming(null)}
        onSubmit={async (v) => {
          if (!renaming) return;
          try { const upd = await chatApi.patchChat(renaming.id, { title: v }); if (renaming.id === current) setChatInfo(upd); chats.reload(); setRenaming(null); }
          catch (e: any) { toast(e.message, 'err'); }
        }} />
      <TextPromptSheet visible={Boolean(correctMsg)} title="Corrigir comportamento do bot" multiline okLabel="Salvar regra"
        hint={`A regra será salva na memória do bot ${botsById[correctMsg?.bot || info?.bot || 'default']?.name || 'Agent'} e vale nas próximas conversas.`}
        label="O que o bot deve fazer (ou nunca mais fazer)?" placeholder="Ex.: Nunca usar tabelas no WhatsApp; sempre resumir em até 3 tópicos."
        onClose={() => setCorrectMsg(null)}
        onSubmit={async (v) => {
          if (!correctMsg) return;
          try {
            await chatApi.correctFeedback({ chatId: current, messageId: correctMsg.id, botId: correctMsg.bot || info?.bot || 'default', correction: v });
            toast('Regra salva na memória do bot!');
            setMessages((ms) => ms.map((x) => (x.id === correctMsg.id ? { ...x, corrected: true, correctionNote: v } : x)));
            setCorrectMsg(null);
          } catch (e: any) { toast(e.message || 'Erro ao salvar regra', 'err'); }
        }} />
      {capture ? <CaptureSheet kind={capture.kind} m={capture.m} chat={info} bots={bots} onClose={() => setCapture(null)} onOpen={(r) => router.push(r as any)} /> : null}
      {selText ? <SelectTextSheet text={selText} onClose={() => setSelText('')} /> : null}
      {current ? <ParallelTaskSheet visible={taskOpen} chatId={current} bots={bots} onClose={() => setTaskOpen(false)} onStarted={tasksL.reload} /> : null}
      <UndoSheet visible={undoOpen} onClose={() => setUndoOpen(false)} />
      {moveChat ? <MoveProjectSheet chat={moveChat} projects={projectsL.data || []} onSelect={(pid, p) => moveToProject(moveChat, pid, p)} onClose={() => setMoveChat(null)} /> : null}
      {limitModal ? <LimitSheet limit={limitModal} refreshing={refreshingLimit} onRefresh={refreshLimit} onClose={() => setLimitModal(null)}
        onSwitch={() => { setLimitModal(null); setTimeout(() => setShowModel(true), 300); }} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: theme.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
  headCenter: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headTitle: { color: theme.text, fontSize: 16, fontWeight: '800' },
  headSub: { color: theme.muted, fontSize: 12 },
  unreadDot: { position: 'absolute', top: 0, right: -2, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: theme.warn, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  muted: { color: theme.muted, fontSize: 12.5 },
  err: { color: theme.danger, padding: 10, textAlign: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  emptyTitle: { color: theme.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  sug: { padding: 12, borderRadius: 14, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, gap: 2 },
  sugWrap: { gap: 6, marginLeft: 36 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 10, marginTop: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.cardAlt },
  tasks: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginHorizontal: 10, marginTop: 8, padding: 8, borderRadius: 12, backgroundColor: theme.card },
  taskChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.cardAlt },
  toBottom: { position: 'absolute', right: 16, bottom: 130, width: 40, height: 40, borderRadius: 20, backgroundColor: theme.cardAlt, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, elevation: 4 },
  sessNote: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 10, marginTop: 6, padding: 8, borderRadius: 12, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border },
});
