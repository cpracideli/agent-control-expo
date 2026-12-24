// Chat — porte nativo Liquid Glass iOS 26 de agent-control-panel/src/pages/Chat.jsx.
// Conversas web da ponte com streaming ao vivo (SSE via expo/fetch), markdown, ferramentas/delegações, cartões de
// pergunta/aprovação, anexos (galeria/câmera/arquivos), nota de voz, respostas faladas, seleção de bot/modelo/esforço,
// /auto, @menções e /skills, fork, correção de comportamento, captura (ticket/memória/rascunho), tarefas paralelas,
// checkpoints, projetos, sessões WhatsApp/Telegram vinculadas e limites de provedor.
import { PulseDot } from '@/components/motion';
import { GalleryContext } from '@/components/media/gallery';
import { conversationImages } from '@/lib/media/gallery';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '@/constants/theme';
import { GlassGroup, GlassSurface, NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { clampRubber, enterSoftInverted, project } from '@/lib/motion';
import { GlassPill } from '@/components/ui';
import { ProvIcon } from '@/components/ProvIcon';
import { useDock } from '@/lib/dock';
import { hashToRoute, useNavigateScreen } from '@/lib/ops/nav';
import { chatApi, eventsUrl, type Bot, type Chat, type Message } from '@/lib/chat/bridge';
import { openSSE, type SSEHandle } from '@/lib/chat/sse';
import { readUriBase64, speak, stopAudio } from '@/lib/chat/media';
import { channelLabel, chatChannel, isSessionLocked, sessionNotice } from '@/lib/chat/chatChannel';
import { formatResetInfo, getProviderLimitStatus, isBridgeControlCommand } from '@/lib/chat/providerLimits';
import { Composer, type ComposerHandle, type PendingFile, type VoiceClip } from '@/components/chat/Composer';
import { newLive, reconcileLive, type Live } from '@/lib/chat/liveRun';
import { LiveRun, MessageItem, type MenuItem, type MsgActions } from '@/components/chat/MessageItem';
import { BotAvatar } from '@/components/chat/parts';
import { useVoiceCallChat, voiceCall } from '@/lib/voice/callStore';
import { Badge, IconBtn, ToastHost, confirmAsk, useToast } from '@/components/chat/kit';
import {
  ActionMenu,
  CaptureSheet,
  ChatListSheet,
  LimitSheet,
  ModelPickerSheet,
  MoveProjectSheet,
  ParallelTaskSheet,
  SelectTextSheet,
  TextPromptSheet,
  UndoSheet,
  autoModeStatus,
  modelLabel,
} from '@/components/chat/sheets';

const LAST_CHAT_KEY = 'acp_last_chat';
const VOICE_KEY = 'acp_voice';
const DEFAULT_TITLES = ['Nova conversa', 'Conversa web', 'New conversation'];
const msgCache = new Map<string, { chat: Chat; messages: Message[] }>();
// Última resposta em andamento vista em cada conversa: ao reabrir, os passos já recebidos voltam junto.
const liveCache = new Map<string, Live>();

// Polling leve (equivalente ao useLoad do painel com interval).
function usePoll<T>(fn: (() => Promise<T>) | null, deps: unknown[], interval = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const fnRef = useRef(fn);
  const aliveRef = useRef(true);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const reload = useCallback(async () => {
    if (!fnRef.current) return;
    if (aliveRef.current) setLoading(true);
    try {
      const next = await fnRef.current();
      if (!aliveRef.current) return;
      setData(next);
      setError('');
    } catch (e: any) {
      if (!aliveRef.current) return;
      setError(e.message || 'Erro');
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    reload();
    if (!interval) return undefined;
    const x = setInterval(() => {
      if (AppState.currentState === 'active') reload();
    }, interval);
    return () => clearInterval(x);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload, setData };
}

function matchTrace(m: Message, traces: any[]): string {
  if (m.traceId) return m.traceId;
  const ts = m.at ? Date.parse(m.at) : NaN;
  if (!Number.isFinite(ts) || !traces.length) return '';
  let best: any = null;
  let diff = Infinity;
  for (const tr of traces) {
    if (!tr?.id || !tr.endedAt) continue;
    const d = Math.abs(Number(tr.endedAt) - ts);
    if (d <= 20000 && d < diff) {
      best = tr;
      diff = d;
    }
  }
  if (best) return best.id;
  const ms = Number(m.usage?.ms) || 0;
  if (!ms) return '';
  for (const tr of traces) {
    if (!tr?.id || !tr.startedAt) continue;
    const d = Math.abs(Number(tr.startedAt) - (ts - ms));
    if (d <= 25000 && d < diff) {
      best = tr;
      diff = d;
    }
  }
  return best?.id || '';
}

export default function ChatScreen() {
  return (
    <ToastHost>
      <ChatInner />
    </ToastHost>
  );
}

function ChatInner() {
  const t = useTheme();
  const toast = useToast();
  const router = useRouter();
  const navigateScreen = useNavigateScreen();
  const { dock } = useDock();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ chat?: string; prefill?: string }>();
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // ---------- dados ----------
  const evSeq = useRef(0); // muda a cada evento do SSE: resposta HTTP pedida antes disso está velha
  const syncFromList = useRef<(list: Chat[], seq: number) => void>(() => {});
  const chats = usePoll(async () => {
    const seq = evSeq.current;
    const list = await chatApi.chats();
    if (Array.isArray(list)) syncFromList.current(list, seq);
    return list;
  }, [], 15000);
  const providers = usePoll(() => chatApi.providers(), []);
  const usage = usePoll(() => chatApi.usage(), [], 60000);
  const botsL = usePoll(() => chatApi.bots(), [], 60000);
  const skillsL = usePoll(() => chatApi.skills(), [], 60000);
  const settingsL = usePoll(() => chatApi.settings(), [], 60000);
  const projectsL = usePoll(() => chatApi.projects(), [], 30000);
  const bots = useMemo(() => (Array.isArray(botsL.data) ? botsL.data : []), [botsL.data]);
  const botsById = useMemo(() => Object.fromEntries(bots.map((b) => [b.id, b])) as Record<string, Bot>, [bots]);
  const webChats = useMemo(() => (chats.data || []).filter((c) => c.kind === 'web' || !c.kind), [chats.data]);

  const [current, setCurrent] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  }, [current]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatInfo, setChatInfo] = useState<Chat | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const liveRef = useRef(live);
  const liveChat = useRef<string | null>(null); // conversa a que `live` pertence
  useEffect(() => {
    liveRef.current = live;
    const id = liveChat.current;
    if (!id) return;
    if (live) liveCache.set(id, live);
    else liveCache.delete(id);
  }, [live]);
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
  const [kbOpen, setKbOpen] = useState(false);
  const [kbHeight, setKbHeight] = useState(0);
  const [headerH, setHeaderH] = useState(0);
  const [composerH, setComposerH] = useState(0);

  useEffect(() => {
    const onShow = (e: any) => {
      setKbOpen(true);
      const h = Number(e?.endCoordinates?.height || 0);
      if (h > 0) setKbHeight(h);
    };
    const onHide = () => {
      setKbOpen(false);
      setKbHeight(0);
    };
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEv, onShow);
    const s2 = Keyboard.addListener(hideEv, onHide);
    const s3 = Platform.OS === 'ios' ? Keyboard.addListener('keyboardDidShow', onShow) : null;
    const s4 = Platform.OS === 'ios' ? Keyboard.addListener('keyboardDidHide', onHide) : null;
    return () => {
      s1.remove();
      s2.remove();
      s3?.remove();
      s4?.remove();
    };
  }, []);

  const composerBottomPad = kbOpen
    ? 8
    : Platform.OS === 'web'
      ? Math.max(insets.bottom, 8)
      : Platform.OS === 'ios'
        ? Math.max(insets.bottom, 84) + 8
        : Math.max(insets.bottom, 8);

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
  const runningTasks = (Array.isArray(tasksL.data) ? tasksL.data : []).filter((tk: any) => tk.status === 'running');
  const tracesL = usePoll(current ? () => chatApi.traces(current) : null, [current]);
  const traces = useMemo(
    () => (Array.isArray(tracesL.data?.traces) ? tracesL.data.traces : Array.isArray(tracesL.data) ? tracesL.data : []),
    [tracesL.data],
  );

  // voz e última conversa persistidas
  useEffect(() => {
    (async () => {
      const [last, v] = await Promise.all([AsyncStorage.getItem(LAST_CHAT_KEY), AsyncStorage.getItem(VOICE_KEY)]);
      setVoiceModeState(v === '1');
      if (!params.chat && last) setCurrent(last);
      setRestored(true);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setVoiceMode = (on: boolean) => {
    AsyncStorage.setItem(VOICE_KEY, on ? '1' : '0');
    setVoiceModeState(on);
    if (!on) stopAudio();
  };
  // Ligação com o bot: vive em VoiceCallHost (raiz do app) e guarda a conversa em que começou.
  const callChat = useVoiceCallChat();
  const callRef = useRef(false);
  useEffect(() => {
    callRef.current = Boolean(callChat);
  }, [callChat]);
  const speakRef = useRef({ voiceMode, lastVoice: false });
  useEffect(() => {
    speakRef.current.voiceMode = voiceMode;
  }, [voiceMode]);

  // ---------- rascunhos vazios (apaga conversa nova sem mensagens ao sair dela) ----------
  const emptyDrafts = useRef(new Set<string>());
  const discardEmptyDraft = useCallback((id: string | null) => {
    if (!id || !emptyDrafts.current.delete(id)) return;
    chatApi
      .messages(id)
      .then(({ messages: h }) => {
        if (Array.isArray(h) && !h.length) {
          msgCache.delete(id);
          return chatApi.deleteChat(id);
        }
      })
      .then(() => chats.reload())
      .catch(() => {});
  }, [chats]);
  const sendingChat = useRef<string | null>(null);
  const switchChat = useCallback((id: string | null) => {
    if (currentRef.current && currentRef.current !== id && sendingChat.current !== currentRef.current) {
      discardEmptyDraft(currentRef.current);
    }
    setCurrent(id);
    if (id) AsyncStorage.setItem(LAST_CHAT_KEY, id);
  }, [discardEmptyDraft]);
  const select = (id: string) => {
    glassHaptic.selection();
    switchChat(id);
    setShowList(false);
  };

  // deep link: /chat?chat=ID&prefill=texto (ex.: Skills › Usar no chat)
  useEffect(() => {
    if (!params.chat && !params.prefill) return;
    const chatParam = params.chat ? String(params.chat) : '';
    const prefillParam = params.prefill ? String(params.prefill) : '';
    const raf = requestAnimationFrame(() => {
      router.setParams({ chat: '', prefill: '' } as any);
      if (chatParam) switchChat(chatParam.startsWith('web:') ? chatParam : 'web:' + chatParam);
      if (prefillParam) setText(prefillParam);
    });
    return () => cancelAnimationFrame(raf);
  }, [params.chat, params.prefill, router, switchChat]);

  // seleciona a primeira conversa se nenhuma (ou uma apagada) estiver aberta
  useEffect(() => {
    if (!restored || chats.loading || !chats.data) return;
    if (!webChats.length) {
      if (!current) return;
      const raf = requestAnimationFrame(() => setCurrent(null));
      return () => cancelAnimationFrame(raf);
    }
    if (!current || !webChats.some((c) => c.id === current)) {
      if (current && emptyDrafts.current.has(current)) return;
      const nextId = webChats.filter((c) => !c.archived)[0]?.id || webChats[0].id;
      const raf = requestAnimationFrame(() => switchChat(nextId));
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [webChats, current, restored, chats.loading, chats.data, switchChat]);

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
      const prompt = [
        'Crie um título curto e específico para esta conversa, em português.',
        'Responda somente com o título, sem aspas nem explicações, com no máximo 7 palavras.',
        '',
        String(first.text || first.transcript).slice(0, 3000),
      ].join('\n');
      const r = await chatApi.council(prompt, [chat.provider]);
      const resp = r.synthesis || r.opinions?.find((o: any) => o.provider === chat.provider)?.text || '';
      const title = resp
        .replace(/^\s*["'`]+|["'`]+\s*$/g, '')
        .replace(/^(título|title)\s*:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60);
      if (!title) return;
      const latest = await chatApi.messages(id);
      if (!latest.chat || !DEFAULT_TITLES.includes(latest.chat.title)) return;
      const upd = await chatApi.patchChat(id, { title });
      if (currentRef.current === id) setChatInfo(upd);
      chats.reload();
    } catch {
      /* mantém o título */
    }
  };

  // ---------- histórico + eventos ao vivo ----------
  // Traz também o estado da execução (running/queued): é o que reidrata o "trabalhando…" ao voltar.
  const loadMessages = useCallback(async (id: string) => {
    try {
      let r: Awaited<ReturnType<typeof chatApi.messages>>;
      let seq: number;
      let tries = 0;
      do {
        seq = evSeq.current;
        r = await chatApi.messages(id);
      } while (seq !== evSeq.current && currentRef.current === id && ++tries < 3);
      msgCache.set(id, r);
      if (currentRef.current === id) {
        const last = r.messages?.at(-1);
        const list = r.messages || [];
        // Evento chegou no meio do pedido: não descarta mensagem mais nova que a resposta.
        const late = seq !== evSeq.current && liveChat.current === id;
        setMessages((ms) =>
          late ? [...list, ...ms.filter((m) => (m.at || '') > (last?.at || '') && !list.some((x) => x.id === m.id))] : list,
        );
        setChatInfo(r.chat);
        setLoadErr('');
        if (r.chat && !late && liveChat.current === id) {
          const at = last?.role === 'user' && last.at ? Date.parse(last.at) : 0;
          setLive((l) => reconcileLive(l, r.chat, at));
        }
      }
    } catch (e: any) {
      if (currentRef.current === id) setLoadErr(e.message);
    } finally {
      if (currentRef.current === id) setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    syncFromList.current = (list, seq) => {
      const id = currentRef.current;
      const c = id && list.find((x) => x.id === id);
      if (!id || !c || seq !== evSeq.current || liveChat.current !== id) return;
      if (c.running) setLive((l) => reconcileLive(l, c));
      // Terminou (ou está na fila) sem o evento chegar: busca o histórico, que resolve os dois casos.
      else if (liveRef.current || c.queued) void loadMessages(id);
    };
  }, [loadMessages]);

  const markRead = (id: string) => {
    if (AppState.currentState === 'active') {
      chatApi
        .patchChat(id, { read: true })
        .then(() => chats.reload())
        .catch(() => {});
    }
  };

  const sseRef = useRef<SSEHandle | null>(null);
  const chatsRef = useRef<Chat[]>([]);
  useEffect(() => {
    chatsRef.current = webChats;
  }, [webChats]);
  useEffect(() => {
    let cancelled = false;
    if (!current) {
      liveChat.current = null;
      const raf = requestAnimationFrame(() => {
        if (cancelled) return;
        setMessages([]);
        setChatInfo(null);
        setLive(null);
      });
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf);
      };
    }
    const id = current;
    let synced = false;
    liveChat.current = null;
    const cached = msgCache.get(id);
    const raf = requestAnimationFrame(() => {
      if (cancelled || currentRef.current !== id) return;
      setMessages(cached?.messages || []);
      setChatInfo(cached?.chat || null);
      // Mostra na hora o que a lista já sabe; hello e histórico confirmam em seguida.
      const row = chatsRef.current.find((c) => c.id === id);
      liveChat.current = id;
      if (!synced) setLive(row ? reconcileLive(liveCache.get(id) || null, row) : null);
      setLoadErr('');
      setQueuedAhead(0);
      setMsgSearch('');
      setMsgSearchOpen(false);
      setAtBottom(true);
      setLoadingMsgs(!cached);
      void loadMessages(id);
    });

    // Um passo recebido prova que há execução, mesmo que o `start` tenha se perdido.
    const patchLive = (fn: (l: Live) => Live) => setLive((l) => fn(l || newLive(Date.now(), { local: true })));
    const sse = openSSE(eventsUrl(id), (ev) => {
      if (currentRef.current !== id) return;
      evSeq.current += 1;
      switch (ev.type) {
        case 'hello':
          if (ev.running) {
            const mine = liveChat.current === id;
            const kept = liveCache.get(id) || null;
            synced = true;
            liveChat.current = id;
            setLive((l) => reconcileLive(mine ? l : kept, { running: ev.running, pendingPrompt: ev.prompt }));
          }
          // Sem `running` pode ser só a preparação: quem decide é o histórico, que traz também a fila.
          loadMessages(id);
          break;
        case 'message': {
          setMessages((ms) => (ms.some((m) => m.id === ev.message.id) ? ms : [...ms, ev.message]));
          if (ev.message.role === 'assistant') {
            markRead(id);
            const sp = speakRef.current;
            // Durante a ligação quem fala é a própria tela de ligação.
            if (!callRef.current && !ev.message.error && !ev.message.stopped && ev.message.text && (sp.voiceMode || sp.lastVoice)) {
              speak(ev.message.id, id, ev.message.tts).catch(() => {});
            }
          }
          break;
        }
        case 'update':
          setMessages((ms) =>
            ms.map((m) => {
              if (m.id !== ev.id) return m;
              const p = ev.patch || {};
              if (p.meta && m.meta) {
                const meta = { ...m.meta, ...p.meta };
                if (p.meta.card && m.meta.card) {
                  meta.card = {
                    ...m.meta.card,
                    ...p.meta.card,
                    ...(p.meta.card.done || m.meta.card.done
                      ? { done: { ...(m.meta.card.done || {}), ...(p.meta.card.done || {}) } }
                      : {}),
                  };
                }
                return { ...m, ...p, meta };
              }
              return { ...m, ...p };
            }),
          );
          break;
        case 'start':
          setLive(newLive(Date.now(), { local: true, provider: ev.provider, bot: ev.bot }));
          setQueuedAhead((q) => Math.max(0, q - 1));
          tracesL.reload();
          break;
        case 'init':
          patchLive((l) => ({ ...l, model: ev.model, mcp: ev.mcp }));
          break;
        case 'text':
          patchLive((l) => ({ ...l, texts: [...l.texts, ev.text], phase: 'writing' }));
          break;
        case 'tool':
          patchLive((l) => ({
            ...l,
            tools: [...l.tools, { id: ev.id, name: ev.name, input: ev.input, t0: Date.now() }],
            phase: 'thinking',
          }));
          break;
        case 'tool_result':
          patchLive((l) => ({
            ...l,
            tools: l.tools.map((x) =>
              x.id === ev.id
                ? { ...x, result: ev.text, isError: ev.isError, ms: x.t0 ? Date.now() - x.t0 : undefined }
                : x,
            ),
            phase: 'thinking',
          }));
          break;
        case 'delegation':
          patchLive((l) => ({
            ...l,
            delegations: l.delegations.some((d) => d.id === ev.ask.id)
              ? l.delegations.map((d) => (d.id === ev.ask.id ? ev.ask : d))
              : [...l.delegations, ev.ask],
          }));
          break;
        case 'prompt':
          patchLive((l) => ({
            ...l,
            prompts: l.prompts.some((p) => p.id === ev.prompt.id)
              ? l.prompts.map((p) => (p.id === ev.prompt.id ? ev.prompt : p))
              : [...l.prompts, ev.prompt],
          }));
          glassHaptic.medium();
          chats.reload();
          break;
        case 'idle':
          setLive(null);
          setQueuedAhead(0);
          chats.reload();
          tracesL.reload();
          autoTitle(id);
          markRead(id);
          break;
        default:
      }
    });
    sseRef.current = sse;
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      sseRef.current = null;
      sse.close();
    };
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  // voltar ao app: recarrega histórico e lista
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        chats.reload();
        if (currentRef.current) loadMessages(currentRef.current);
      }
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // voltar para a aba do Chat: mesma sincronização (e reconecta o stream se ele ficou mudo)
  useFocusEffect(
    useCallback(() => {
      sseRef.current?.check();
      if (currentRef.current) void loadMessages(currentRef.current);
    }, [loadMessages]),
  );

  // ---------- derivados ----------
  const info: Chat | null =
    (chatInfo && (!chatInfo.id || chatInfo.id === current) ? chatInfo : null) ||
    webChats.find((c) => c.id === current) ||
    null;
  const sessChat = info ? webChats.find((c) => c.id === info.id) || info : null;
  const sessNote = sessionNotice(sessChat);
  const lockHint = isSessionLocked(sessChat)
    ? `Sessão ao vivo do ${channelLabel(chatChannel(sessChat))}: troque de bot ou reinicie por lá (/bot, /new).`
    : '';
  const activeBot =
    botsById[info?.bot || 'default'] || botsById.default || bots.find((b) => b.isDefault) || undefined;
  const activeProject = useMemo(() => {
    const pid = sessChat?.projectId || info?.projectId;
    if (!pid) return null;
    return {
      ...(sessChat?.project || info?.project || {}),
      ...((projectsL.data || []).find((p) => p.id === pid) || {}),
    };
  }, [sessChat, info, projectsL.data]);
  const ml = modelLabel(info, providers.data);
  const autoMode = autoModeStatus(info, activeBot, settingsL.data?.routing);
  const autoOn = autoMode.on && !autoMode.locked;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const activeLimit = useMemo(
    () => getProviderLimitStatus(usage.data, info, providers.data, nowMs),
    [usage.data, info, providers.data, nowMs],
  );
  const unreadOthers = webChats.filter(
    (c) => c.id !== current && !c.archived && (c.unread || c.pendingPrompt),
  ).length;

  const shown = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return q ? messages.filter((m) => (m.text || m.transcript || '').toLowerCase().includes(q)) : messages;
  }, [messages, msgSearch]);

  const retryTexts = useMemo(() => {
    let last: string | null = null;
    const map: Record<string, string | null> = {};
    for (const m of shown) {
      map[m.id] = m.role === 'assistant' ? last : null;
      if (m.role === 'user' && m.text) last = m.text;
    }
    return map;
  }, [shown]);

  const reversed = useMemo(() => [...shown].reverse(), [shown]);

  // Imagens da conversa para o visualizador (getter estável, sem re-renderizar as mensagens).
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const gallery = useCallback(() => conversationImages(messagesRef.current), []);
  // Mensagens que já existiam ao abrir a conversa não animam; só as que chegam depois.
  const knownMsgs = useRef<{ ready: boolean; ids: Set<string> }>({ ready: false, ids: new Set() });
  useEffect(() => {
    knownMsgs.current = { ready: false, ids: new Set() };
  }, [current]);
  useEffect(() => {
    const k = knownMsgs.current;
    if (!messages.length) return;
    messages.forEach((m) => k.ids.add(m.id));
    k.ready = true;
  }, [messages]);
  const lastMsg = !msgSearch && !live && shown.length ? shown[shown.length - 1] : null;
  const suggestions =
    lastMsg && lastMsg.role === 'assistant' && lastMsg.id !== dismissedSug && Array.isArray(lastMsg.suggestions)
      ? lastMsg.suggestions
      : [];

  // ---------- ações ----------
  const newChat = async (projectId = '') => {
    try {
      glassHaptic.selection();
      const c = await chatApi.newWeb(projectId ? { projectId } : {});
      emptyDrafts.current.add(c.id);
      await chats.reload();
      select(c.id);
      setTimeout(() => composer.current?.focus(), 350);
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const send = async (voice?: VoiceClip | null, override?: string) => {
    const msg = (override !== undefined ? override : text).trim();
    const pending = override !== undefined ? [] : files;
    if (!msg && !pending.length && !voice) return false;
    if (voice || !isBridgeControlCommand(msg)) {
      const blocked = getProviderLimitStatus(usage.data, info, providers.data, Date.now());
      if (blocked) {
        glassHaptic.warning();
        setLimitModal(blocked);
        return false;
      }
    }
    let id = current;
    setSending(true);
    sendingChat.current = id;
    try {
      const payload: any[] = await Promise.all(
        pending.map(async (f) => ({ name: f.name, type: f.type, data: await readUriBase64(f.uri) })),
      );
      if (voice) {
        payload.push({ name: voice.name, type: voice.type, data: await readUriBase64(voice.uri), voice: true });
      }
      if (!id) {
        const c = await chatApi.newWeb({});
        id = c.id;
        sendingChat.current = id;
        emptyDrafts.current.add(c.id);
        switchChat(c.id);
      }
      if (override === undefined) {
        setText('');
        setFiles([]);
      }
      speakRef.current.lastVoice = Boolean(voice);
      const r = await chatApi.send(id, msg, payload);
      emptyDrafts.current.delete(id);
      if (r?.injected) toast('Passada para a tarefa em andamento');
      else if (r?.ahead) {
        setQueuedAhead(r.ahead);
        toast(`Na fila: ${r.ahead} à frente`);
      }
      setAtBottom(true);
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
      chats.reload();
      return true;
    } catch (e: any) {
      toast(e.message, 'err');
      if (override === undefined) {
        setText(msg);
        setFiles(pending);
      }
      return false;
    } finally {
      setSending(false);
      sendingChat.current = null;
    }
  };

  const startCall = async () => {
    glassHaptic.medium();
    if (callChat) {
      voiceCall.minimize(false);
      return;
    }
    Keyboard.dismiss();
    stopAudio();
    try {
      let id = current;
      if (!id) {
        const c = await chatApi.newWeb({});
        id = c.id;
        emptyDrafts.current.add(c.id);
        switchChat(c.id);
        chats.reload();
      }
      speakRef.current.lastVoice = false;
      voiceCall.start({ chatId: id, bot: activeBot, messages: current === id ? messages : [] });
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };
  const callBlocked = () => {
    const blocked = getProviderLimitStatus(usage.data, info, providers.data, Date.now());
    if (!blocked) return '';
    const r = formatResetInfo(blocked.resetsAt, Date.now());
    return 'Limite de uso do provedor atingido' + (r?.countdown ? ` (libera em ${r.countdown})` : '') + '.';
  };

  const callTool = live?.tools.length ? String(live.tools[live.tools.length - 1].name) : '';
  useEffect(() => {
    voiceCall.setBlockedCheck(callBlocked);
  });
  useEffect(() => {
    if (callChat && callChat === current) voiceCall.feed({ bot: activeBot, messages, toolName: callTool });
  }, [callChat, current, activeBot, messages, callTool]);

  const change = async (b: any) => {
    if (!current) return;
    if (lockHint && (b.reset || ('bot' in b && b.bot !== info?.bot))) {
      toast(lockHint, 'err');
      return;
    }
    const prev = chatInfo;
    if (
      info &&
      (b.bot ||
        'provider' in b ||
        'model' in b ||
        'effort' in b ||
        'agyModel' in b ||
        'agyEffort' in b ||
        'dsModel' in b)
    ) {
      setChatInfo({ ...info, ...b });
    }
    try {
      setChatInfo(await chatApi.patchChat(current, b));
      chats.reload();
    } catch (e: any) {
      setChatInfo(prev);
      toast(e.message, 'err');
    }
  };

  const setAutoLock = async (next: boolean) => {
    if (!info || !current || autoBusy) return;
    const locked = Boolean(info.autoLock || info.tierLock || info.providerLock);
    if (next === locked) return;
    const prev = chatInfo;
    setAutoBusy(true);
    setChatInfo({ ...info, autoLock: next, tierLock: next, providerLock: next });
    try {
      setChatInfo(await chatApi.patchChat(current, { autoLock: next }));
      chats.reload();
      toast(
        next ? 'Auto fixo: modelo e provedor travados nesta conversa' : 'Roteamento automático liberado nesta conversa',
      );
    } catch (e: any) {
      setChatInfo(prev);
      toast(e.message, 'err');
    } finally {
      setAutoBusy(false);
    }
  };

  const reset = async () => {
    await change({ reset: true });
    toast('A próxima mensagem começa uma sessão nova (o histórico fica).');
  };

  const stop = async () => {
    if (!current) return;
    glassHaptic.medium();
    try {
      await chatApi.stopChat(current);
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const remove = async (target: Chat | null) => {
    const id = target?.id || current;
    if (!id) return;
    if (!(await confirmAsk('Apagar conversa?', 'Apagar esta conversa e o histórico dela?', 'Apagar'))) return;
    try {
      emptyDrafts.current.delete(id);
      msgCache.delete(id);
      await chatApi.deleteChat(id);
      if (id === current) setCurrent(null);
      chats.reload();
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const clearAll = async () => {
    if (!webChats.length) return;
    if (
      !(await confirmAsk(
        'Apagar todas as conversas?',
        `${webChats.length} conversas e históricos serão apagados.`,
        'Apagar',
      ))
    )
      return;
    try {
      await Promise.all(webChats.map((c) => chatApi.deleteChat(c.id).catch(() => {})));
      msgCache.clear();
      emptyDrafts.current.clear();
      AsyncStorage.removeItem(LAST_CHAT_KEY);
      setCurrent(null);
      setMessages([]);
      setChatInfo(null);
      setShowList(false);
      toast('Todas as conversas foram apagadas');
      chats.reload();
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const togglePin = async (c: Chat) => {
    try {
      await chatApi.patchChat(c.id, { pinned: !c.pinned });
      chats.reload();
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const toggleArchive = async (c: Chat) => {
    try {
      await chatApi.patchChat(c.id, { archived: !c.archived });
      chats.reload();
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const moveToProject = async (c: Chat, pid: string, p: any) => {
    try {
      const upd = await chatApi.patchChat(c.id, { projectId: pid || '' });
      if (c.id === current) setChatInfo(upd);
      chats.reload();
      projectsL.reload();
      toast(pid && p ? `Movida para ${p.name}` : 'Conversa desvinculada do projeto');
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const openTraces = (traceId = '') => {
    if (!current) return;
    navigateScreen('command', {
      tab: 'flow',
      chat: current,
      scope: traceId ? 'run' : 'chat',
      ...(traceId ? { trace: traceId } : {}),
    });
  };

  const refreshLimit = async () => {
    setRefreshingLimit(true);
    try {
      const fresh = await chatApi.usage();
      usage.setData(fresh);
      const next = getProviderLimitStatus(fresh, info, providers.data, Date.now());
      if (next) setLimitModal(next);
      else {
        setLimitModal(null);
        toast('Limite liberado: pode enviar');
      }
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setRefreshingLimit(false);
    }
  };

  const latest = useRef<MsgActions>(null as any);
  useEffect(() => {
    latest.current = {
      resend: (txt) => {
        setText(txt);
        composer.current?.focus();
      },
      quote: (txt) => {
        const snip = txt
          .trim()
          .split('\n')
          .slice(0, 3)
          .map((l) => '> ' + l)
          .join('\n');
        setText((p) => (p ? p + '\n' : '') + snip + '\n\n');
        composer.current?.focus();
      },
      fork: async (m) => {
        if (!current) return;
        try {
          const r = await chatApi.forkChat(current, { upToMessageId: m.id });
          if (r?.chat?.id) {
            toast('Conversa ramificada (Fork)');
            await chats.reload();
            select(r.chat.id);
          }
        } catch (e: any) {
          toast(e.message || 'Falha ao ramificar', 'err');
        }
      },
      correct: (m) => setCorrectMsg(m),
      retry: (txt) => {
        send(null, txt);
      },
      trace: (tid) => openTraces(tid),
      capture: (kind, m) => setCapture({ kind, m }),
      updateCard: (id, card) =>
        setMessages((ms) => ms.map((x) => (x.id === id ? { ...x, meta: { ...(x.meta || {}), card } } : x))),
      menu: (title, items) => setMenu({ title, items }),
      selectText: (txt) => setSelText(txt),
    };
  });

  const actions = useMemo<MsgActions>(
    () => ({
      resend: (txt) => latest.current.resend(txt),
      quote: (txt) => latest.current.quote(txt),
      fork: (m) => latest.current.fork(m),
      correct: (m) => latest.current.correct(m),
      retry: (txt) => latest.current.retry(txt),
      trace: (tid) => latest.current.trace(tid),
      capture: (k, m) => latest.current.capture(k, m),
      updateCard: (i, c) => latest.current.updateCard(i, c),
      menu: (title, i) => latest.current.menu(title, i),
      selectText: (txt) => latest.current.selectText(txt),
    }),
    [],
  );

  const moreItems: MenuItem[] = [
    info && { icon: 'hardware-chip-outline', label: 'Modelo e esforço', onPress: () => setShowModel(true) },
    info && {
      icon: 'refresh-circle-outline',
      label: 'Nova sessão (zera o contexto)',
      onPress: () => {
        if (lockHint) toast(lockHint, 'err');
        else reset();
      },
    },
    info && { icon: 'pencil-outline', label: 'Renomear', onPress: () => setRenaming(info) },
    {
      icon: voiceMode ? 'volume-mute-outline' : 'volume-high-outline',
      label: voiceMode ? 'Desligar modo voz' : 'Modo voz (lê as respostas)',
      onPress: () => setVoiceMode(!voiceMode),
    },
    info && { icon: 'search-outline', label: 'Buscar nas mensagens', onPress: () => setMsgSearchOpen(true) },
    info && {
      icon: 'layers-outline',
      label: runningTasks.length ? `Nova tarefa paralela (${runningTasks.length} rodando)` : 'Nova tarefa paralela',
      onPress: () => setTaskOpen(true),
    },
    info && {
      icon: 'sparkles-outline',
      label: 'Conselho multi-modelo (/council)',
      onPress: () => {
        setText((p) => (p.startsWith('/council ') ? p : '/council ' + p));
        composer.current?.focus();
      },
    },
    info && { icon: 'git-network-outline', label: 'Grafo e waterfall (fluxo)', onPress: () => openTraces('') },
    info && {
      icon: 'folder-outline',
      label: activeProject ? `Projeto: ${activeProject.name || ''}` : 'Mover para projeto',
      onPress: () => setMoveChat(info),
    },
    { icon: 'arrow-undo-outline', label: 'Checkpoints e desfazer', onPress: () => setUndoOpen(true) },
    { icon: 'desktop-outline', label: 'Abrir Computador ao Vivo', onPress: () => navigateScreen('computer') },
    { icon: 'call-outline', label: 'Ligações do WhatsApp (IA)', onPress: () => navigateScreen('calls') },
    info && { icon: 'trash-outline', label: 'Apagar conversa', danger: true, onPress: () => remove(info) },
  ];

  const onListScroll = (e: any) => {
    const b = e.nativeEvent.contentOffset.y < 120;
    if (b !== atBottom) setAtBottom(b);
  };

  const projectName = activeProject?.name;
  const botName = activeBot?.name;
  const pillSub = useMemo(() => {
    if (live) return 'trabalhando…';
    const parts: string[] = [];
    if (autoOn) parts.push('Auto');
    if (ml?.name) parts.push(ml.name);
    if (!autoOn && ml?.effort) parts.push(ml.effort);
    if (projectName) parts.push(projectName);
    return parts.join(' · ') || botName || 'Agent';
  }, [live, autoOn, ml, projectName, botName]);

  // ---------- gestos nativos para abrir menus ----------
  const anyModalOpen = Boolean(
    showModel ||
      showMore ||
      menu ||
      renaming ||
      correctMsg ||
      capture ||
      selText ||
      taskOpen ||
      undoOpen ||
      moveChat ||
      limitModal,
  );
  const reducedMotion = useReducedMotion();
  const pillPullY = useSharedValue(0);
  const pillDidEnd = useSharedValue(false);

  // ---------- drawer de Conversas (empurra a tela do chat) ----------
  const { width: winW } = useWindowDimensions();
  const DW = Math.round(winW * 0.82);
  const drawerX = useSharedValue(0); // 0 = fechado, DW = aberto
  const drawerStart = useSharedValue(0);
  const listOpenSV = useSharedValue(false);
  const SPRING = { damping: 30, stiffness: 300, mass: 0.9 } as const;

  useEffect(() => {
    if (showList) Keyboard.dismiss();
    // Se o gesto já assentou nesse estado (com a velocidade do dedo), não reinicia a mola.
    if (listOpenSV.get() === showList) return;
    listOpenSV.set(showList);
    drawerX.set(reducedMotion ? withTiming(showList ? DW : 0, { duration: 160 }) : withSpring(showList ? DW : 0, SPRING));
  }, [showList, DW]); // eslint-disable-line react-hooks/exhaustive-deps

  const setListOpen = useCallback((v: boolean) => {
    if (v) glassHaptic.light();
    setShowList(v);
  }, []);

  const openMoreByGesture = useCallback(() => {
    glassHaptic.light();
    setShowMore(true);
  }, []);

  // Pan 1:1: abre arrastando para a direita (com a lista fechada), fecha arrastando para a esquerda (aberta).
  // Ativa com 8px na horizontal e falha cedo se o dedo for vertical (rolagem do chat).
  const makeDrawerPan = (allowMore: boolean) =>
    Gesture.Pan()
      .enabled(!anyModalOpen)
      .activeOffsetX(allowMore ? [-24, 8] : [-8, 8])
      .failOffsetY([-12, 12])
      .onBegin(() => {
        cancelAnimation(drawerX);
        drawerStart.set(drawerX.get());
      })
      .onUpdate((e) => {
        drawerX.set(clampRubber(drawerStart.get() + e.translationX, 0, DW, 90));
      })
      .onEnd((e) => {
        const wasOpen = listOpenSV.get();
        if (allowMore && !wasOpen && drawerX.get() < 1 && (e.translationX < -56 || e.velocityX < -550)) {
          drawerX.set(withSpring(0, SPRING));
          scheduleOnRN(openMoreByGesture);
          return;
        }
        const projected = drawerX.get() + project(e.velocityX);
        const open = projected > DW / 2;
        listOpenSV.set(open);
        drawerX.set(
          reducedMotion
            ? withTiming(open ? DW : 0, { duration: 160 })
            : withSpring(open ? DW : 0, { ...SPRING, overshootClamping: true, velocity: e.velocityX }),
        );
        if (open !== wasOpen) scheduleOnRN(setListOpen, open);
      })
      .onFinalize((_e, success) => {
        if (!success && drawerX.get() !== (listOpenSV.get() ? DW : 0)) {
          drawerX.set(withSpring(listOpenSV.get() ? DW : 0, SPRING));
        }
      });

  const chatSwipeGesture = makeDrawerPan(true);
  const closeSwipeGesture = makeDrawerPan(false);

  const pushStyle = useAnimatedStyle(() => ({
    borderColor: drawerX.get() > 1 ? 'rgba(255,255,255,0.12)' : 'transparent',
    borderRadius: interpolate(drawerX.get(), [0, DW * 0.25, DW], [0, 24, 40], 'clamp'),
    transform: [
      { translateX: drawerX.get() },
      { scale: interpolate(drawerX.get(), [0, DW], [1, 0.95], 'clamp') },
    ],
  }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: interpolate(drawerX.get(), [0, DW], [0, 1], 'clamp') }));

  const openModelByGesture = useCallback(() => {
    if (!info) return;
    glassHaptic.light();
    setShowModel(true);
  }, [info]);

  const headerPullGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!anyModalOpen && Boolean(info))
        .activeOffsetY(16)
        .failOffsetX([-20, 20])
        .onBegin(() => {
          cancelAnimation(pillPullY);
          pillDidEnd.set(false);
        })
        .onUpdate((e) => {
          const dy = e.translationY;
          pillPullY.set(dy > 0 ? Math.min(dy * 0.32, 18) : dy * 0.08);
        })
        .onEnd((e) => {
          pillDidEnd.set(true);
          const shouldOpen = e.translationY > 36 || e.velocityY > 400;
          pillPullY.set(
            reducedMotion
              ? withTiming(0, { duration: 120 })
              : withSpring(0, { damping: 22, stiffness: 360, mass: 0.7 }),
          );
          if (shouldOpen) {
            scheduleOnRN(openModelByGesture);
          }
        })
        .onFinalize(() => {
          if (!pillDidEnd.get() && pillPullY.get() !== 0) {
            pillPullY.set(
              reducedMotion
                ? withTiming(0, { duration: 120 })
                : withSpring(0, { damping: 22, stiffness: 360, mass: 0.7 }),
            );
          }
        }),
    [anyModalOpen, info, openModelByGesture, pillDidEnd, pillPullY, reducedMotion],
  );

  const pillPullStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: pillPullY.get() }],
  }));

  // ---------- render ----------
  const header = (
    <View
      pointerEvents="box-none"
      style={[s.header, { paddingTop: insets.top + 6 }]}
    >
      <Pressable
        onPress={() => {
          glassHaptic.selection();
          setShowList(true);
        }}
        accessibilityRole="button"
        accessibilityLabel="Histórico de conversas"
        style={({ pressed }) => ({
          opacity: pressed ? 0.78 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        })}
      >
        <GlassSurface isInteractive style={s.circleBtn}>
          <NativeIcon sf="line.3.horizontal" fallback="menu" size={19} color={t.text} weight="medium" />
        </GlassSurface>
        {unreadOthers ? (
          <View style={[s.unreadDot, { backgroundColor: t.danger }]}>
            <Text style={s.unreadText}>{unreadOthers > 9 ? '9+' : unreadOthers}</Text>
          </View>
        ) : null}
      </Pressable>

      <GestureDetector gesture={headerPullGesture}>
        <Animated.View collapsable={false} pointerEvents="box-none" style={[s.pillWrap, pillPullStyle]}>
          <Pressable
            style={({ pressed }) => [
              s.pillPressable,
              { opacity: pressed ? 0.84 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
            ]}
            onPress={() => {
              if (!info) return;
              glassHaptic.selection();
              setShowModel(true);
            }}
            onLongPress={() => {
              if (!info) return;
              glassHaptic.medium();
              setRenaming(info);
            }}
            accessibilityRole="button"
            accessibilityLabel="Selecionar bot e modelo"
          >
            <GlassSurface isInteractive style={s.botPill}>
              <PulseDot color={activeLimit ? t.danger : live ? t.warn : t.ok} size={8} active={Boolean(live) && !activeLimit} />
              <ProvIcon id={info?.provider || providers.data?.defaultProvider || 'claude'} size={15} />
              <View style={s.pillTxt}>
                <Text style={[s.headTitle, { color: t.text }]} numberOfLines={1}>
                  {info?.title || activeBot?.name || 'Chat'}
                </Text>
                <Text style={[s.headSub, { color: activeLimit ? t.danger : t.muted }]} numberOfLines={1}>
                  {pillSub}
                </Text>
              </View>
              <NativeIcon sf="chevron.down" fallback="chevron-down" size={12} color={t.muted} weight="semibold" />
            </GlassSurface>
          </Pressable>
        </Animated.View>
      </GestureDetector>

      <GlassGroup spacing={6} pointerEvents="box-none" style={s.headRight}>
        <Pressable
          onPress={startCall}
          accessibilityRole="button"
          accessibilityLabel={`Ligar para ${activeBot?.name || 'o bot'}`}
          style={({ pressed }) => ({
            opacity: pressed ? 0.78 : 1,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <GlassSurface isInteractive style={s.circleBtn}>
            <NativeIcon sf="phone.fill" fallback="call" size={17} color={t.text} weight="medium" />
          </GlassSurface>
        </Pressable>

        <Pressable
          onPress={() => newChat()}
          accessibilityRole="button"
          accessibilityLabel="Nova conversa"
          style={({ pressed }) => ({
            opacity: pressed ? 0.78 : 1,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <GlassSurface isInteractive style={s.circleBtn}>
            <NativeIcon sf="square.and.pencil" fallback="create-outline" size={18} color={t.text} weight="medium" />
          </GlassSurface>
        </Pressable>

        <Pressable
          onPress={() => {
            glassHaptic.selection();
            setShowMore(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Mais opções"
          style={({ pressed }) => ({
            opacity: pressed ? 0.78 : 1,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <GlassSurface isInteractive style={s.circleBtn}>
            <NativeIcon sf="ellipsis" fallback="ellipsis-horizontal" size={18} color={t.text} weight="semibold" />
          </GlassSurface>
        </Pressable>
      </GlassGroup>
    </View>
  );

  const listHeader = (
    <View style={{ gap: 8, paddingTop: 4 }}>
      {live ? (
        <LiveRun
          live={live}
          bot={botsById[live.bot || info?.bot || 'default'] || activeBot}
          botsById={botsById}
          onStop={stop}
          onTrace={() => {
            const r = traces.find((tr: any) => tr.status === 'running');
            openTraces(r?.id || '');
          }}
          onPromptAnswered={(u) =>
            setLive((l) => l && { ...l, prompts: l.prompts.map((p) => (p.id === u.id ? u : p)) })
          }
        />
      ) : null}
      {suggestions.length ? (
        <View style={s.sugWrap}>
          {suggestions.map((sg, i) => (
            <GlassPill
              key={(sg.label || '') + i}
              style={s.sugPill}
              onPress={async () => {
                if (sending) return;
                const ok = await send(null, (sg as any).text || sg.prompt || sg.label);
                if (ok && lastMsg) setDismissedSug(lastMsg.id);
              }}
            >
              <View style={{ flexShrink: 1, gap: 1 }}>
                <Text style={{ color: t.text, fontWeight: '600', fontSize: 13.5 }} numberOfLines={2}>
                  {sg.label}
                </Text>
                {sg.description ? (
                  <Text style={[s.muted, { color: t.muted }]} numberOfLines={2}>
                    {sg.description}
                  </Text>
                ) : null}
              </View>
            </GlassPill>
          ))}
        </View>
      ) : null}
    </View>
  );

  const topInsetPad = Math.max(headerH, insets.top + 56);
  const bottomInsetPad = Math.max(composerH, composerBottomPad + 64) + (kbOpen ? kbHeight : 0);

  const emptyState = (
    <View style={[s.empty, { paddingTop: topInsetPad + 16, paddingBottom: bottomInsetPad + 16 }]}>
      {loadingMsgs ? (
        <ActivityIndicator color={t.accent} />
      ) : (
        <>
          {activeProject ? (
            <View style={[s.projBadge, { backgroundColor: t.accent + '1a' }]}>
              <NativeIcon sf="folder.fill" fallback="folder-outline" size={30} color={t.accent} />
            </View>
          ) : (
            <BotAvatar bot={activeBot} size={64} />
          )}
          <Text style={[s.emptyTitle, { color: t.text }]}>{activeProject?.name || 'Fale com o agente'}</Text>
          <Text style={[s.muted, { color: t.muted, textAlign: 'center', fontSize: 14, maxWidth: 300 }]}>
            {activeProject
              ? activeProject.description || activeProject.repo?.fullName || 'Conversa vinculada ao projeto.'
              : 'Mesmo agente do WhatsApp, com as mesmas ferramentas, MCPs e memória. As respostas aparecem aqui ao vivo.'}
          </Text>
          <View style={{ gap: 8, alignSelf: 'stretch', marginTop: 10 }}>
            {(activeProject
              ? [
                  'Explique a estrutura deste projeto',
                  'Verifique git status e pendências locais',
                  'Revise os arquivos principais e sugira melhorias',
                ]
              : [
                  'Quais MCPs você tem disponíveis agora?',
                  'Liste meus agendamentos',
                  'Quanto espaço em disco o container está usando?',
                ]
            ).map((sg) => (
              <Pressable
                key={sg}
                onPress={() => {
                  glassHaptic.light();
                  setText(sg);
                  composer.current?.focus();
                }}
                style={({ pressed }) => ({
                  opacity: pressed ? 0.78 : 1,
                  transform: [{ scale: pressed ? 0.99 : 1 }],
                })}
              >
                <GlassSurface isInteractive style={s.emptySug}>
                  <Text style={{ color: t.text, fontSize: 14.5, fontWeight: '500', flex: 1 }}>{sg}</Text>
                  <NativeIcon sf="arrow.up.right" fallback="arrow-forward" size={14} color={t.muted} />
                </GlassSurface>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );

  return (
    <View style={[s.root, { backgroundColor: t.isDark ? '#1a1a1c' : '#f2f2f5', overflow: 'hidden' }]}>
      <ChatListSheet
        visible={showList}
        x={drawerX}
        openSV={listOpenSV}
        width={DW}
        bottomOffset={Platform.OS === 'web' ? 0 : Math.max(insets.bottom, Platform.OS === 'ios' ? 84 : 0)}
        onClose={() => setShowList(false)}
        chats={webChats}
        current={current}
        bots={botsById}
        projects={projectsL.data || []}
        loading={chats.loading}
        onRefresh={chats.reload}
        onSelect={select}
        onNew={(pid) => {
          setShowList(false);
          newChat(pid || '');
        }}
        onRename={(c) => {
          setShowList(false);
          setTimeout(() => setRenaming(c), 300);
        }}
        onDelete={remove}
        onTogglePin={togglePin}
        onToggleArchive={toggleArchive}
        onMove={(c) => {
          setShowList(false);
          setTimeout(() => setMoveChat(c), 300);
        }}
        onClearAll={clearAll}
        onSettings={() => {
          setShowList(false);
          navigateScreen('more');
        }}
        onProjects={() => {
          setShowList(false);
          navigateScreen('projects');
        }}
      />
      <Animated.View
        style={[
          { flex: 1, backgroundColor: t.bg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
          pushStyle,
        ]}
      >
      <GestureDetector gesture={chatSwipeGesture}>
        <View collapsable={false} style={{ flex: 1 }}>
          {!messages.length && !live ? (
            emptyState
          ) : (
            <GalleryContext.Provider value={gallery}>
              <FlatList
                ref={listRef}
                data={reversed}
                inverted
                keyExtractor={(m) => m.id}
                renderItem={({ item }) => {
                  const fresh = knownMsgs.current.ready && !knownMsgs.current.ids.has(item.id);
                  return (
                  <Animated.View entering={fresh && !reducedMotion ? enterSoftInverted : undefined}>
                  <MessageItem
                    m={item}
                    chatId={current || ''}
                    bot={botsById[item.bot || info?.bot || 'default'] || activeBot}
                    botsById={botsById}
                    traceId={item.role === 'assistant' ? matchTrace(item, traces) : ''}
                    retryText={retryTexts[item.id] ?? null}
                    actions={actions}
                  />
                  </Animated.View>
                  );
                }}
                ListHeaderComponent={listHeader}
                ListFooterComponent={
                  msgSearch && !shown.length ? (
                    <Text style={[s.muted, { color: t.muted, textAlign: 'center', marginVertical: 24 }]}>
                      Nada encontrado.
                    </Text>
                  ) : undefined
                }
                contentContainerStyle={{
                  paddingHorizontal: 14,
                  paddingTop: bottomInsetPad + 10,
                  paddingBottom: topInsetPad + 10,
                }}
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustContentInsets={false}
                keyboardDismissMode="interactive"
                keyboardShouldPersistTaps="handled"
                onScroll={onListScroll}
                scrollEventThrottle={64}
                initialNumToRender={14}
                maxToRenderPerBatch={10}
                windowSize={11}
                removeClippedSubviews={Platform.OS === 'android'}
              />
            </GalleryContext.Provider>
          )}
        </View>
      </GestureDetector>

      <View
        pointerEvents="box-none"
        style={s.topOverlay}
        onLayout={(e) => {
          const h = Math.ceil(e.nativeEvent.layout.height);
          if (h > 0 && Math.abs(h - headerH) > 1) setHeaderH(h);
        }}
      >
        {header}

        {msgSearchOpen ? (
          <GlassSurface style={s.searchBar}>
            <NativeIcon sf="magnifyingglass" fallback="search" size={15} color={t.muted} />
            <TextInput
              autoFocus
              value={msgSearch}
              onChangeText={setMsgSearch}
              placeholder="Buscar nesta conversa"
              placeholderTextColor={t.muted}
              selectionColor={t.accent}
              style={{ flex: 1, color: t.text, paddingVertical: 8, fontSize: 15 }}
            />
            <IconBtn
              icon="close"
              label="Fechar busca"
              onPress={() => {
                setMsgSearchOpen(false);
                setMsgSearch('');
              }}
            />
          </GlassSurface>
        ) : null}

        {runningTasks.length ? (
          <GlassSurface style={s.tasks}>
            <NativeIcon sf="square.stack.3d.up" fallback="layers-outline" size={14} color={t.accent} />
            {runningTasks.map((tk: any) => (
              <View key={tk.id} style={[s.taskChip, { backgroundColor: t.sunken }]}>
                <ActivityIndicator size="small" color={t.accent} />
                <Text style={{ color: t.text, fontSize: 12, maxWidth: 160 }} numberOfLines={1}>
                  {tk.title}
                </Text>
                <Pressable
                  hitSlop={8}
                  onPress={() =>
                    chatApi
                      .stopTask(tk.id)
                      .then(() => tasksL.reload())
                      .catch((e) => toast(e.message, 'err'))
                  }
                >
                  <NativeIcon sf="xmark" fallback="close" size={12} color={t.muted} />
                </Pressable>
              </View>
            ))}
          </GlassSurface>
        ) : null}

        {loadErr ? (
          <GlassSurface style={s.errBanner}>
            <Text style={[s.err, { color: t.danger }]}>{loadErr}</Text>
          </GlassSurface>
        ) : null}
      </View>

      <KeyboardAvoidingView
        pointerEvents="box-none"
        style={s.bottomKAV}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View pointerEvents="box-none" style={s.bottomStack}>
          {!atBottom ? (
            <Pressable
              style={({ pressed }) => [
                s.toBottomWrap,
                {
                  opacity: pressed ? 0.8 : 1,
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                },
              ]}
              onPress={() => {
                glassHaptic.light();
                listRef.current?.scrollToOffset({ offset: 0, animated: true });
                setAtBottom(true);
              }}
              accessibilityLabel="Ir para o fim"
            >
              <GlassSurface isInteractive style={s.toBottom}>
                <NativeIcon sf="arrow.down" fallback="arrow-down" size={18} color={t.text} weight="semibold" />
              </GlassSurface>
            </Pressable>
          ) : null}

          <View
            pointerEvents="box-none"
            style={{ paddingBottom: composerBottomPad }}
            onLayout={(e) => {
              const h = Math.ceil(e.nativeEvent.layout.height);
              if (h > 0 && Math.abs(h - composerH) > 1) setComposerH(h);
            }}
          >
            {queuedAhead > 0 ? (
              <View pointerEvents="box-none" style={{ alignItems: 'center', marginBottom: 4 }}>
                <Badge kind="warn">{queuedAhead} na fila aguardando</Badge>
              </View>
            ) : null}
            {sessNote ? (
              <GlassSurface style={s.sessNote}>
                <NativeIcon
                  sf={sessNote.channel === 'whatsapp' ? 'message.fill' : 'paperplane.fill'}
                  fallback={sessNote.channel === 'whatsapp' ? 'logo-whatsapp' : 'paper-plane'}
                  size={14}
                  color={sessNote.channel === 'whatsapp' ? '#25d366' : '#2aabee'}
                />
                <Text style={[s.muted, { color: t.muted, flex: 1 }]}>
                  {sessNote.live
                    ? `Sessão ao vivo do ${channelLabel(sessNote.channel)}: o que você enviar aqui entra na mesma conversa.`
                    : `Histórico arquivado do ${channelLabel(sessNote.channel)}.`}
                </Text>
              </GlassSurface>
            ) : null}
            {activeLimit ? (
              <Pressable
                onPress={() => {
                  glassHaptic.light();
                  setLimitModal(activeLimit);
                }}
              >
                <GlassSurface isInteractive tintColor={t.danger} style={s.sessNote}>
                  <NativeIcon sf="exclamationmark.triangle" fallback="warning-outline" size={14} color={t.danger} />
                  <Text style={[s.muted, { flex: 1, color: t.danger }]}>
                    Limite de uso do provedor atingido. Toque para detalhes.
                  </Text>
                </GlassSurface>
              </Pressable>
            ) : null}
            <Composer
              ref={composer}
              text={text}
              setText={setText}
              files={files}
              setFiles={setFiles}
              onSend={() => {
                send();
              }}
              onSendVoice={(v) => {
                send(v);
              }}
              onStop={stop}
              sending={sending}
              running={Boolean(live)}
              bots={bots}
              skills={skillsL.data || []}
              model={ml}
              autoOn={autoOn}
              limited={Boolean(activeLimit)}
              onModel={() => setShowModel(true)}
              placeholder={`Mensagem para ${activeBot?.name || 'Agent'}…`}
            />
          </View>
        </View>
      </KeyboardAvoidingView>

      <GestureDetector gesture={closeSwipeGesture}>
        <Animated.View
          pointerEvents={showList ? 'auto' : 'none'}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.38)' }, dimStyle]}
        >
          <Pressable
            style={{ flex: 1 }}
            onPress={() => setShowList(false)}
            accessibilityLabel="Fechar conversas"
          />
        </Animated.View>
      </GestureDetector>
      </Animated.View>
      <ModelPickerSheet
        visible={showModel}
        chat={info}
        providers={providers.data}
        usage={usage.data}
        bots={bots}
        onChange={change}
        onClose={() => setShowModel(false)}
        autoMode={autoMode}
        onAutoMode={setAutoLock}
        autoBusy={autoBusy}
        lockHint={lockHint}
      />
      <ActionMenu
        visible={showMore}
        title={info?.title || 'Conversa'}
        items={moreItems}
        onClose={() => setShowMore(false)}
      />
      <ActionMenu
        visible={Boolean(menu)}
        title={menu?.title}
        items={menu?.items || []}
        onClose={() => setMenu(null)}
      />
      <TextPromptSheet
        visible={Boolean(renaming)}
        title="Renomear conversa"
        label="Título"
        initial={renaming?.title || ''}
        onClose={() => setRenaming(null)}
        onSubmit={async (v) => {
          if (!renaming) return;
          try {
            const upd = await chatApi.patchChat(renaming.id, { title: v });
            if (renaming.id === current) setChatInfo(upd);
            chats.reload();
            setRenaming(null);
          } catch (e: any) {
            toast(e.message, 'err');
          }
        }}
      />
      <TextPromptSheet
        visible={Boolean(correctMsg)}
        title="Corrigir comportamento do bot"
        multiline
        okLabel="Salvar regra"
        hint={`A regra será salva na memória do bot ${botsById[correctMsg?.bot || info?.bot || 'default']?.name || 'Agent'} e vale nas próximas conversas.`}
        label="O que o bot deve fazer (ou nunca mais fazer)?"
        placeholder="Ex.: Nunca usar tabelas no WhatsApp; sempre resumir em até 3 tópicos."
        onClose={() => setCorrectMsg(null)}
        onSubmit={async (v) => {
          if (!correctMsg) return;
          try {
            await chatApi.correctFeedback({
              chatId: current,
              messageId: correctMsg.id,
              botId: correctMsg.bot || info?.bot || 'default',
              correction: v,
            });
            toast('Regra salva na memória do bot!');
            setMessages((ms) =>
              ms.map((x) => (x.id === correctMsg.id ? { ...x, corrected: true, correctionNote: v } : x)),
            );
            setCorrectMsg(null);
          } catch (e: any) {
            toast(e.message || 'Erro ao salvar regra', 'err');
          }
        }}
      />
      {capture ? (
        <CaptureSheet
          kind={capture.kind}
          m={capture.m}
          chat={info}
          bots={bots}
          onClose={() => setCapture(null)}
          onOpen={(r) => {
            const href = hashToRoute(r, dock);
            if (href) router.push(href);
            else navigateScreen(r.replace(/^\/+/, ''));
          }}
        />
      ) : null}
      {selText ? <SelectTextSheet text={selText} onClose={() => setSelText('')} /> : null}
      {current ? (
        <ParallelTaskSheet
          visible={taskOpen}
          chatId={current}
          bots={bots}
          onClose={() => setTaskOpen(false)}
          onStarted={tasksL.reload}
        />
      ) : null}
      <UndoSheet visible={undoOpen} onClose={() => setUndoOpen(false)} />
      {moveChat ? (
        <MoveProjectSheet
          chat={moveChat}
          projects={projectsL.data || []}
          onSelect={(pid, p) => moveToProject(moveChat, pid, p)}
          onClose={() => setMoveChat(null)}
        />
      ) : null}
      {limitModal ? (
        <LimitSheet
          limit={limitModal}
          refreshing={refreshingLimit}
          onRefresh={refreshLimit}
          onClose={() => setLimitModal(null)}
          onSwitch={() => {
            setLimitModal(null);
            setTimeout(() => setShowModel(true), 300);
          }}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  bottomKAV: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
  },
  bottomStack: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillWrap: { flex: 1, alignItems: 'center', minWidth: 0 },
  pillPressable: { maxWidth: '100%' },
  botPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 5,
    maxWidth: '100%',
    gap: 8,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  pillTxt: { flexShrink: 1, minWidth: 0 },
  headTitle: { fontSize: 14, fontWeight: '600', letterSpacing: -0.2 },
  headSub: { fontSize: 11 },
  unreadDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  unreadText: { color: '#ffffff', fontSize: 10, fontWeight: '700' },
  muted: { fontSize: 12.5, lineHeight: 17 },
  errBanner: {
    marginHorizontal: 12,
    marginTop: 6,
    borderRadius: 14,
  },
  err: { padding: 10, textAlign: 'center', fontSize: 13.5 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  projBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center', letterSpacing: -0.4 },
  emptySug: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: 18,
  },
  sugWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginLeft: 36 },
  sugPill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  tasks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 12,
    marginTop: 6,
    padding: 8,
    borderRadius: 16,
  },
  taskChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  toBottomWrap: { alignSelf: 'flex-end', marginRight: 16, marginBottom: 8 },
  toBottom: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
});
