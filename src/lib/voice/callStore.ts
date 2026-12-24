// Ligação em andamento, fora da tela do Chat: assim ela sobrevive a trocar de aba/conversa quando minimizada.
import { useSyncExternalStore } from 'react';
import type { Bot, Message } from '@/lib/chat/bridge';

export type ActiveCall = {
  chatId: string;
  bot?: Bot;
  /** Histórico da conversa da ligação (o Chat alimenta enquanto ela estiver aberta). */
  messages: Message[];
  /** Ferramenta em execução na resposta atual (modo por turno). */
  toolName?: string;
  minimized: boolean;
};

let call: ActiveCall | null = null;
let blocked: () => string = () => '';
const subs = new Set<() => void>();
const set = (next: ActiveCall | null) => {
  call = next;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

export const voiceCall = {
  get: () => call,
  start: (c: Omit<ActiveCall, 'minimized'>) => set({ ...c, minimized: false }),
  feed: (p: Partial<Pick<ActiveCall, 'bot' | 'messages' | 'toolName'>>) => {
    if (call) set({ ...call, ...p });
  },
  minimize: (minimized: boolean) => {
    if (call && call.minimized !== minimized) set({ ...call, minimized });
  },
  end: () => {
    if (call) set(null);
  },
  setBlockedCheck: (f: () => string) => {
    blocked = f;
  },
  checkBlocked: () => blocked(),
};

export const useVoiceCall = () => useSyncExternalStore(subscribe, () => call, () => call);
export const useVoiceCallChat = () => useSyncExternalStore(subscribe, () => call?.chatId || null, () => null);
