// Folhas e modais do Chat: lista de conversas, modelo/provedor/esforço, menu "mais", ações, limites, tarefas, captura, desfazer.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/constants/theme';
import { Input } from '@/components/ui';
import { chatApi, type Bot, type Chat, type Message } from '@/lib/chat/bridge';
import { channelLabel, chatActivity, chatChannel, isLiveSession, linkedChannels, matchesChannel } from '@/lib/chat/chatChannel';
import { formatResetInfo, getProviderLimitStatus, getProviderPickerLimit } from '@/lib/chat/providerLimits';
import { provName } from '@/lib/chat/prov';
import { Badge, Chip, IconBtn, Label, MenuRow, Sheet, SmallBtn, confirmAsk, haptic, useToast } from './kit';
import { BotAvatar } from './parts';
import { CAPTURE_KINDS, type MenuItem } from './MessageItem';

const ago = (iso?: string) => {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(d)) return '';
  if (d < 60) return 'agora';
  if (d < 3600) return Math.floor(d / 60) + ' min';
  if (d < 86400) return Math.floor(d / 3600) + ' h';
  if (d < 86400 * 7) return Math.floor(d / 86400) + ' d';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};

// ---------- lista de conversas ----------
export function ChatListSheet({ visible, onClose, chats, current, bots, projects, loading, onRefresh, onSelect, onNew, onRename, onDelete, onTogglePin, onToggleArchive, onMove, onClearAll }: {
  visible: boolean; onClose: () => void; chats: Chat[]; current: string | null; bots: Record<string, Bot>; projects: any[]; loading: boolean; onRefresh: () => void;
  onSelect: (id: string) => void; onNew: (projectId?: string) => void; onRename: (c: Chat) => void; onDelete: (c: Chat) => void; onTogglePin: (c: Chat) => void;
  onToggleArchive: (c: Chat) => void; onMove: (c: Chat) => void; onClearAll: () => void;
}) {
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [chan, setChan] = useState('all');
  const [proj, setProj] = useState('');
  const [menuFor, setMenuFor] = useState<Chat | null>(null);
  const channels = useMemo(() => linkedChannels(chats), [chats]);
  const projList = useMemo(() => (projects || []).filter((p) => p && !p.archived), [projects]);
  const projById = useMemo(() => Object.fromEntries(projList.map((p) => [p.id, p])), [projList]);
  const archivedCount = chats.filter((c) => c.archived).length;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return chats
      .filter((c) => (archived ? Boolean(c.archived) : !c.archived))
      .filter((c) => matchesChannel(c, channels.length ? chan : 'all'))
      .filter((c) => !proj || (c.projectId || '') === proj)
      .filter((c) => !s || (c.title || '').toLowerCase().includes(s))
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || String(chatActivity(b)).localeCompare(String(chatActivity(a))));
  }, [chats, q, archived, chan, proj, channels.length]);

  const renderRow = ({ item: c }: { item: Chat }) => {
    const ch = chatChannel(c);
    const b = c.bot && c.bot !== 'default' ? bots[c.bot] : null;
    const p = !proj && c.projectId ? projById[c.projectId] || c.project : null;
    const active = c.id === current;
    return (
      <Pressable onPress={() => onSelect(c.id)} onLongPress={() => { haptic('medium'); setMenuFor(c); }} delayLongPress={350}
        style={({ pressed }) => [s.row, active && s.rowOn, pressed && { opacity: 0.7 }]}>
        <View style={s.rowIc}>
          {c.running ? <ActivityIndicator size="small" color={theme.accent} />
            : c.pinned ? <Ionicons name="pin" size={16} color={theme.accent} />
              : ch === 'whatsapp' ? <Ionicons name="logo-whatsapp" size={18} color="#25d366" />
                : ch === 'telegram' ? <Ionicons name="paper-plane" size={16} color="#2aabee" />
                  : <Ionicons name="chatbubble-outline" size={17} color={theme.muted} />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={s.inline}>
            <Text style={[s.title, c.unread && !active && { fontWeight: '800' }]} numberOfLines={1}>{c.title}</Text>
            {isLiveSession(c) ? <Badge kind="ok">ao vivo</Badge> : null}
            {c.pendingPrompt ? <View style={[s.dot, { backgroundColor: theme.danger }]} /> : c.unread && !active ? <View style={[s.dot, { backgroundColor: theme.warn }]} /> : null}
          </View>
          <Text style={s.sub} numberOfLines={1}>
            {p ? (p.emoji ? p.emoji + ' ' : '📁 ') + p.name + ' · ' : ''}{b ? (b.emoji ? b.emoji + ' ' : '') + b.name + ' · ' : ''}{provName(c.provider)} · {c.totals?.runs ?? 0} msgs · {ago(chatActivity(c))}
          </Text>
        </View>
        <IconBtn icon="ellipsis-horizontal" size={16} color={theme.muted} label="Ações" onPress={() => setMenuFor(c)} />
      </Pressable>
    );
  };

  return (
    <Sheet visible={visible} title="Conversas" onClose={onClose} scroll={false} full
      right={<IconBtn icon="create-outline" label="Nova conversa" color={theme.accent} onPress={() => onNew(proj)} />}>
      <View style={{ paddingHorizontal: 14, paddingTop: 8, gap: 8 }}>
        <View style={s.search}>
          <Ionicons name="search" size={15} color={theme.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Buscar conversas" placeholderTextColor={theme.muted} style={{ flex: 1, color: theme.text, fontSize: 15, paddingVertical: 8 }} clearButtonMode="while-editing" />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {channels.length ? ['all', 'web', ...channels].map((c) => <Chip key={c} label={c === 'all' ? 'Todas' : channelLabel(c)} on={chan === c} onPress={() => setChan(c)} />) : null}
          {projList.length ? <Chip label="Sem filtro de projeto" on={!proj} onPress={() => setProj('')} icon="folder-open-outline" /> : null}
          {projList.map((p) => <Chip key={p.id} label={(p.emoji ? p.emoji + ' ' : '') + p.name} on={proj === p.id} onPress={() => setProj(proj === p.id ? '' : p.id)} />)}
        </ScrollView>
      </View>
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        renderItem={renderRow}
        contentContainerStyle={{ padding: 10, gap: 4 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={theme.accent} />}
        ListEmptyComponent={<Text style={[s.sub, { textAlign: 'center', marginTop: 30 }]}>{q ? 'Nenhuma conversa encontrada.' : archived ? 'Nenhuma conversa arquivada.' : 'Nenhuma conversa ainda.'}</Text>}
        ListFooterComponent={
          <View style={{ gap: 8, paddingVertical: 12 }}>
            {(archivedCount > 0 || archived) ? <MenuRow icon="archive-outline" label={archived ? 'Voltar às conversas' : `Arquivadas (${archivedCount})`} onPress={() => setArchived((a) => !a)} /> : null}
            {chats.length ? <MenuRow icon="trash-outline" danger label="Apagar todas as conversas" onPress={onClearAll} /> : null}
          </View>
        }
      />
      <ActionMenu visible={Boolean(menuFor)} title={menuFor?.title || ''} onClose={() => setMenuFor(null)} items={menuFor ? [
        { icon: 'pin-outline', label: menuFor.pinned ? 'Desafixar' : 'Fixar', onPress: () => onTogglePin(menuFor) },
        { icon: 'folder-outline', label: 'Mover para projeto', onPress: () => onMove(menuFor) },
        { icon: 'pencil-outline', label: 'Renomear', onPress: () => onRename(menuFor) },
        { icon: 'archive-outline', label: menuFor.archived ? 'Desarquivar' : 'Arquivar', onPress: () => onToggleArchive(menuFor) },
        { icon: 'trash-outline', label: 'Apagar', danger: true, onPress: () => onDelete(menuFor) },
      ] : []} />
    </Sheet>
  );
}

// ---------- menu de ações genérico ----------
export function ActionMenu({ visible, title, items, onClose }: { visible: boolean; title?: string; items: MenuItem[]; onClose: () => void }) {
  const list = items.filter(Boolean) as Exclude<MenuItem, null | false | undefined | ''>[];
  return (
    <Sheet visible={visible} title={title || 'Ações'} onClose={onClose}>
      {list.map((it, i) => <MenuRow key={i} icon={it.icon} label={it.label} danger={it.danger} onPress={() => { onClose(); setTimeout(it.onPress, 250); }} />)}
    </Sheet>
  );
}

// ---------- modelo / provedor / esforço ----------
export function autoModeStatus(info: any, bot: any, rt: any) {
  const eff = (v: string, g: any) => (v === 'on' ? true : v === 'off' ? false : (!rt || Boolean(g)));
  const bT = bot?.autoTier || '', bP = bot?.autoProvider || '';
  const on = eff(bT, rt?.autoTier) || eff(bP, rt?.autoProvider);
  const locked = Boolean(info?.autoLock || info?.tierLock || info?.providerLock);
  let hint = 'Escolhe provedor e modelo pela complexidade da tarefa';
  if (!on) hint = 'Desligado nas Configurações: ligue o /auto para valer';
  else if (bT === 'off' && bP === 'off') hint = 'O bot ' + (bot?.name || 'bot') + ' fixa modelo e provedor';
  return { locked, on, hint };
}

export function modelLabel(chat: any, providers: any) {
  if (!chat || !providers?.providers?.length) return null;
  const prov = providers.providers.find((p: any) => p.id === chat.provider) || providers.providers[0];
  const agy = chat.provider === 'antigravity', ds = chat.provider === 'deepseek';
  const id = agy ? chat.agyModel : ((ds ? (chat.dsModel || chat.model) : chat.model) || chat.effModel || prov.defaultModel);
  const m = prov.models?.find((x: any) => x.id === id);
  return { name: m ? m.label : (id || provName(chat.provider)), effort: (agy ? chat.agyEffort : (chat.effort || chat.effEffort)) || '' };
}

export function ModelPickerSheet({ visible, chat, providers, usage, bots, onChange, onClose, autoMode, onAutoMode, autoBusy, lockHint }: {
  visible: boolean; chat: any; providers: any; usage: any; bots: Bot[]; onChange: (b: any) => void; onClose: () => void;
  autoMode: { locked: boolean; hint: string }; onAutoMode: (lock: boolean) => void; autoBusy: boolean; lockHint: string;
}) {
  const [, tick] = useState(0);
  useEffect(() => { if (!visible) return; const x = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(x); }, [visible]);
  if (!chat || !providers?.providers?.length) return <Sheet visible={visible} title="Modelo" onClose={onClose}><ActivityIndicator color={theme.accent} /></Sheet>;
  const now = Date.now();
  const prov = providers.providers.find((p: any) => p.id === chat.provider) || providers.providers[0];
  const agy = chat.provider === 'antigravity', ds = chat.provider === 'deepseek';
  const currentModel = agy ? chat.agyModel : (ds ? (chat.dsModel || chat.model) : chat.model);
  const agyModel = agy && prov.models.find((m: any) => m.id === chat.agyModel);
  const efforts: string[] = agy ? (agyModel ? agyModel.efforts || [] : []) : prov.efforts || [];
  const currentEffort = agy ? chat.agyEffort : chat.effort;
  const rawDef = (!currentModel && chat.effModel) || prov.defaultModel || '';
  const defObj = prov.models.find((m: any) => m.id === rawDef);
  const defaultLabel = agy ? 'Modelo padrão' : `Padrão da conta (${defObj ? defObj.label : rawDef || '—'})`;
  const provLimit = getProviderPickerLimit(usage, prov.id, providers, now);
  const auto = !autoMode.locked;
  const limitSub = (lim: any) => {
    if (!lim) return undefined;
    const r = lim.resetsAt ? formatResetInfo(lim.resetsAt, now, 'pt-BR') : null;
    return r?.compactCountdown ? `Limite atingido · libera em ${r.compactCountdown}` : 'Limite atingido';
  };
  return (
    <Sheet visible={visible} title="Modelo" onClose={onClose}>
      {bots.length > 1 ? (
        <>
          <Label>Bot</Label>
          {lockHint ? <Text style={s.sub}>{lockHint}</Text> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {bots.map((b) => {
              const on = (chat.bot || 'default') === b.id;
              return (
                <Pressable key={b.id} disabled={Boolean(lockHint)} onPress={() => { if (!on) { haptic('select'); onChange({ bot: b.id }); } }} style={[s.botChip, on && { borderColor: theme.accent }, lockHint ? { opacity: 0.5 } : null]}>
                  <BotAvatar bot={b} size={22} /><Text style={{ color: theme.text, fontWeight: on ? '800' : '500' }} numberOfLines={1}>{b.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}
      <Label>Provedor</Label>
      <MenuRow icon="color-wand-outline" label="Automático" sub={autoMode.hint} on={auto} disabled={autoBusy} onPress={() => { if (!auto) { haptic('select'); onAutoMode(false); } }} />
      {providers.providers.map((p: any) => {
        const active = !auto && p.id === prov.id;
        const lim = p.installed ? getProviderPickerLimit(usage, p.id, providers, now) : null;
        return (
          <MenuRow key={p.id} icon="server-outline" label={p.name} disabled={!p.installed} on={active}
            sub={!p.installed ? 'Não instalado' : limitSub(lim)}
            right={lim ? <Badge kind="err">{Math.round(lim.percent)}%</Badge> : undefined}
            onPress={() => { if (!active) { haptic('select'); if (p.id === chat.provider) onAutoMode(true); else onChange({ provider: p.id }); } }} />
        );
      })}
      {!auto ? (
        <>
          <Label>Modelo</Label>
          <MenuRow label={defaultLabel} on={!currentModel} onPress={() => { if (currentModel) { haptic('select'); onChange(agy ? { agyModel: '', agyEffort: '' } : ds ? { model: '', dsModel: '' } : { model: '' }); } }} />
          {prov.models.map((m: any) => {
            const active = currentModel === m.id;
            const ml = !provLimit ? getProviderLimitStatus(usage, { ...chat, provider: prov.id, ...(agy ? { agyModel: m.id } : ds ? { model: m.id, dsModel: m.id } : { model: m.id }) }, providers, now) : null;
            return <MenuRow key={m.id} label={m.label} on={active} sub={limitSub(ml)} right={ml ? <Badge kind="err">{Math.round(ml.percent)}%</Badge> : undefined}
              onPress={() => { if (!active) { haptic('select'); onChange(agy ? { agyModel: m.id, agyEffort: '' } : ds ? { model: m.id, dsModel: m.id } : { model: m.id }); } }} />;
          })}
          {efforts.length ? (
            <>
              <Label>Esforço</Label>
              <View style={s.seg}>
                {['', ...efforts].map((e) => {
                  const on = (currentEffort || '') === e;
                  return (
                    <Pressable key={e || 'def'} style={[s.segBtn, on && s.segOn]} onPress={() => { if (!on) { haptic('select'); onChange(agy ? { agyEffort: e } : { effort: e }); } }}>
                      <Text style={{ color: on ? theme.accentText : theme.text, fontWeight: '700', fontSize: 13 }}>{e || 'Padrão'}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

// ---------- limite do provedor ----------
export function LimitSheet({ limit, refreshing, onRefresh, onSwitch, onClose }: { limit: any; refreshing: boolean; onRefresh: () => void; onSwitch: () => void; onClose: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!limit) return; const x = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(x); }, [limit]);
  if (!limit) return null;
  const r = formatResetInfo(limit.resetsAt, now, 'pt-BR');
  const p = limit.providerName || provName(limit.provider);
  const reason = limit.reason || ({ session: `Limite da sessão do ${p} atingido.`, weekly: `Limite semanal do ${p} atingido.`, balance: `Saldo do ${p} esgotado.` } as any)[limit.kind] || `O ${p} atingiu o limite de uso.`;
  return (
    <Sheet visible title="Limite de uso atingido" onClose={onClose}>
      <View style={s.inline}><Ionicons name="warning" size={20} color={theme.warn} /><Text style={[s.title, { flex: 1 }]}>{p}{limit.groupLabel ? ' · ' + limit.groupLabel : ''}</Text><Badge kind="err">{Math.round(Number(limit.percent) || 100)}%</Badge></View>
      <Text style={{ color: theme.text }}>{reason}</Text>
      <Text style={s.sub}>Sua mensagem ficou no campo de texto; nada foi enviado.</Text>
      {limit.stale ? <Text style={[s.sub, { color: theme.warn }]}>Os dados de uso podem estar desatualizados.</Text> : null}
      <View style={s.limitBox}>
        {!limit.resetsAt ? <><Text style={{ color: theme.text }}>Horário de liberação desconhecido</Text><SmallBtn icon="refresh" label={refreshing ? 'Atualizando…' : 'Atualizar status'} busy={refreshing} onPress={onRefresh} /></>
          : r.expired ? <><Text style={{ color: theme.text }}>O limite pode já ter sido liberado</Text><SmallBtn icon="refresh" variant="primary" label="Atualizar status" busy={refreshing} onPress={onRefresh} /></>
            : <><Text style={s.sub}>Libera em</Text><Text style={{ color: theme.text, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{r.countdown}</Text>{r.resetAtLabel ? <Text style={s.sub}>{r.resetAtLabel}</Text> : null}</>}
      </View>
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Fechar" onPress={onClose} />
        <SmallBtn icon="swap-horizontal" variant="primary" label="Trocar de provedor" onPress={onSwitch} />
      </View>
    </Sheet>
  );
}

// ---------- prompt de texto (renomear / corrigir) ----------
export function TextPromptSheet({ visible, title, hint, label, initial = '', placeholder, multiline, okLabel = 'Salvar', onSubmit, onClose }: {
  visible: boolean; title: string; hint?: string; label?: string; initial?: string; placeholder?: string; multiline?: boolean; okLabel?: string; onSubmit: (v: string) => Promise<void> | void; onClose: () => void;
}) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) setV(initial); }, [visible, initial]);
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {hint ? <Text style={s.sub}>{hint}</Text> : null}
      {label ? <Label>{label}</Label> : null}
      <Input value={v} onChangeText={setV} autoFocus placeholder={placeholder} multiline={multiline} style={multiline ? { minHeight: 90, textAlignVertical: 'top' } : undefined} />
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn label={okLabel} variant="primary" busy={busy} disabled={!v.trim()} onPress={async () => { setBusy(true); try { await onSubmit(v.trim()); } finally { setBusy(false); } }} />
      </View>
    </Sheet>
  );
}

// ---------- tarefa paralela ----------
export function ParallelTaskSheet({ visible, chatId, bots, onClose, onStarted }: { visible: boolean; chatId: string; bots: Bot[]; onClose: () => void; onStarted: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [bot, setBot] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await chatApi.startTask({ parentChatId: chatId, title: title.trim(), prompt: prompt.trim(), bot: bot || undefined, readOnly });
      toast('Tarefa paralela iniciada'); setTitle(''); setPrompt(''); onStarted(); onClose();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} title="🧵 Nova tarefa paralela" onClose={onClose}>
      <Text style={s.sub}>Roda em segundo plano sem travar esta conversa e entrega o resultado aqui ao terminar.</Text>
      <Label>Título</Label>
      <Input value={title} onChangeText={setTitle} placeholder="Ex.: Pesquisar preços de voo" />
      <Label>Bot</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label="Bot desta conversa" on={!bot} onPress={() => setBot('')} />
        {bots.map((b) => <Chip key={b.id} label={(b.emoji ? b.emoji + ' ' : '') + b.name} on={bot === b.id} onPress={() => setBot(b.id)} />)}
      </ScrollView>
      <Label>Instrução completa</Label>
      <Input value={prompt} onChangeText={setPrompt} multiline placeholder="O que executar em paralelo..." style={{ minHeight: 110, textAlignVertical: 'top' }} />
      <View style={s.inline}><Switch value={readOnly} onValueChange={setReadOnly} /><Text style={{ color: theme.text }}>Modo somente leitura</Text></View>
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn icon="layers-outline" variant="primary" label="Iniciar em paralelo" busy={busy} disabled={!title.trim() || !prompt.trim()} onPress={submit} />
      </View>
    </Sheet>
  );
}

// ---------- captura (ticket / memória / rascunho) ----------
const plain = (t: string) => String(t || '').replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[#>\-*+\s]+|[*_`~]+/gm, '').replace(/[ \t]+/g, ' ').trim();
function suggestTitle(text: string, max = 80) {
  const lines = plain(text).split('\n').map((l) => l.trim()).filter(Boolean);
  const line = lines.find((l) => !/^\(?(?:Áudio|Audio)\s+transcrito\b/i.test(l)) || lines[0] || '';
  const sentence = (line.match(/^(.{12,}?[.!?])(\s|$)/) || [])[1] || line;
  return sentence.length > max ? sentence.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : sentence;
}
const slugify = (t: string) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'nota-do-chat';

export function CaptureSheet({ kind, m, chat, bots, onClose, onOpen }: { kind: 'ticket' | 'memory' | 'draft'; m: Message; chat: Chat | null; bots: Bot[]; onClose: () => void; onOpen: (route: string) => void }) {
  const toast = useToast();
  const text = String(m.text || m.transcript || '').trim();
  const botId = m.bot || chat?.bot || 'default';
  const botName = bots.find((b) => b.id === botId)?.name || botId;
  const when = m.at ? new Date(m.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const origin = `Origem: chat "${chat?.title || 'sem título'}" · ${m.role === 'user' ? 'mensagem do usuário' : 'resposta de ' + botName}${when ? ' em ' + when : ''}.`;
  const [f, setF] = useState(() => ({
    title: suggestTitle(text),
    description: kind === 'memory' ? plain(text).replace(/\s+/g, ' ').slice(0, 140) : text + '\n\n' + origin,
    priority: 'medium', bot: botId, type: 'project',
    body: kind === 'memory' ? text + '\n\n_' + origin + '_' : text,
    channel: 'whatsapp', to: '', subject: suggestTitle(text, 70),
  }));
  const set = (k: keyof typeof f) => (v: string) => setF((c) => ({ ...c, [k]: v }));
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      if (kind === 'ticket') {
        const r: any = await chatApi.addTicket({ title: f.title.trim(), description: f.description, priority: f.priority, bot: f.bot });
        const id = r?.id || r?.ticket?.id;
        toast(id ? `Ticket ${id} criado` : 'Ticket criado', 'ok', { label: 'Board', onPress: () => onOpen('/board') });
      } else if (kind === 'memory') {
        await chatApi.saveLocalMemory({ name: slugify(f.title), title: f.title.trim(), description: f.description.replace(/\n/g, ' ').trim(), type: f.type, body: f.body });
        toast('Salvo na memória', 'ok', { label: 'Abrir', onPress: () => onOpen('/memory') });
      } else {
        await chatApi.addDraft({ channel: f.channel, to: f.to.trim(), body: f.body, bot: botId, chatId: chat?.id || '', note: 'Criado a partir do chat', ...(f.channel === 'email' ? { subject: f.subject } : {}) });
        toast('Rascunho criado para revisão', 'ok', { label: 'Revisar', onPress: () => onOpen('/inbox') });
      }
      onClose();
    } catch (e: any) { toast(e.message, 'err'); setBusy(false); }
  };
  const valid = kind === 'draft' ? Boolean(f.to.trim() && f.body.trim()) : kind === 'memory' ? Boolean(f.title.trim() && f.body.trim()) : Boolean(f.title.trim());
  return (
    <Sheet visible title={CAPTURE_KINDS[kind].label} onClose={onClose}>
      <View style={s.quote}><Text style={s.sub} numberOfLines={5}>{plain(text)}</Text></View>
      {kind === 'ticket' ? (
        <>
          <Label>Título</Label><Input value={f.title} onChangeText={set('title')} maxLength={140} />
          <Label>Prioridade</Label>
          <View style={s.inline}>{[['low', 'Baixa'], ['medium', 'Média'], ['high', 'Alta']].map(([v, l]) => <Chip key={v} label={l} on={f.priority === v} onPress={() => set('priority')(v)} />)}</View>
          <Label>Bot responsável</Label>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>{bots.map((b) => <Chip key={b.id} label={(b.emoji ? b.emoji + ' ' : '') + b.name} on={f.bot === b.id} onPress={() => set('bot')(b.id)} />)}</ScrollView>
          <Label>Descrição</Label><Input value={f.description} onChangeText={set('description')} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} />
        </>
      ) : kind === 'memory' ? (
        <>
          <Label>Título</Label><Input value={f.title} onChangeText={set('title')} maxLength={100} />
          <Label>Tipo</Label>
          <View style={[s.inline, { flexWrap: 'wrap' }]}>{[['project', 'Projeto'], ['user', 'Sobre o usuário'], ['feedback', 'Preferência'], ['reference', 'Referência']].map(([v, l]) => <Chip key={v} label={l} on={f.type === v} onPress={() => set('type')(v)} />)}</View>
          <Label>Resumo (1 linha)</Label><Input value={f.description} onChangeText={set('description')} maxLength={200} />
          <Label>Conteúdo</Label><Input value={f.body} onChangeText={set('body')} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} />
          <Text style={s.sub}>Vai para a memória geral (Memória › Local), compartilhada por todos os bots.</Text>
        </>
      ) : (
        <>
          <Label>Canal</Label>
          <View style={s.inline}><Chip label="WhatsApp" on={f.channel === 'whatsapp'} onPress={() => set('channel')('whatsapp')} /><Chip label="E-mail" on={f.channel === 'email'} onPress={() => set('channel')('email')} /></View>
          <Label>Para</Label><Input value={f.to} onChangeText={set('to')} autoCapitalize="none" keyboardType={f.channel === 'email' ? 'email-address' : 'phone-pad'} placeholder={f.channel === 'email' ? 'nome@empresa.com' : '5511999998888'} />
          {f.channel === 'email' ? <><Label>Assunto</Label><Input value={f.subject} onChangeText={set('subject')} maxLength={160} /></> : null}
          <Label>Mensagem</Label><Input value={f.body} onChangeText={set('body')} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} />
          <Text style={s.sub}>Nada é enviado agora: o rascunho fica aguardando sua aprovação na Action Inbox.</Text>
        </>
      )}
      <View style={[s.inline, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" busy={busy} disabled={!valid} label={kind === 'ticket' ? 'Criar ticket' : kind === 'memory' ? 'Salvar' : 'Criar rascunho'} onPress={submit} />
      </View>
    </Sheet>
  );
}

// ---------- mover para projeto ----------
export function MoveProjectSheet({ chat, projects, onSelect, onClose }: { chat: Chat; projects: any[]; onSelect: (pid: string, p: any) => void; onClose: () => void }) {
  const list = (projects || []).filter((p) => p && !p.archived);
  return (
    <Sheet visible title="Mover para projeto" onClose={onClose}>
      <MenuRow icon="close-circle-outline" label="Sem projeto" on={!chat.projectId} onPress={() => { onClose(); onSelect('', null); }} />
      {list.map((p) => <MenuRow key={p.id} icon="folder-outline" label={(p.emoji ? p.emoji + ' ' : '') + p.name} sub={p.description || p.repo?.fullName || ''} on={chat.projectId === p.id} onPress={() => { onClose(); onSelect(p.id, p); }} />)}
      {!list.length ? <Text style={s.sub}>Nenhum projeto criado. Crie em Mais › Projetos.</Text> : null}
    </Sheet>
  );
}

// ---------- checkpoints / desfazer ----------
export function UndoSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => chatApi.undoList().then((r) => { setList(r || []); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { if (visible) load(); }, [visible]);
  const snap = async (repo: string, label: string) => {
    setBusy(true);
    try { await chatApi.undoSnapshot({ repo, label }); toast('Snapshot criado (' + repo + ')'); load(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} title="Checkpoints e desfazer" onClose={onClose}>
      <Text style={s.sub}>Crie pontos de restauração git antes de mudanças grandes e reverta em 1 toque.</Text>
      <View style={[s.inline, { flexWrap: 'wrap' }]}>
        <SmallBtn icon="add" variant="primary" label="Snapshot Ponte" disabled={busy} onPress={() => snap('claude-zap', 'Snapshot claude-zap')} />
        <SmallBtn icon="add" label="Snapshot Painel" disabled={busy} onPress={() => snap('agent-control-panel', 'Snapshot painel')} />
      </View>
      {err ? <Text style={{ color: theme.danger }}>{err}</Text> : null}
      {!list ? <ActivityIndicator color={theme.accent} /> : !list.length ? <Text style={s.sub}>Nenhum checkpoint salvo ainda.</Text> : null}
      {(list || []).map((cp) => (
        <View key={cp.id} style={s.cp}>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={[s.inline, { flexWrap: 'wrap' }]}><Text style={s.title}>{cp.label}</Text><Badge>{cp.repo}</Badge><Badge kind="info">{String(cp.ref || '').slice(0, 7)}</Badge></View>
            <Text style={s.sub}>{cp.at ? new Date(cp.at).toLocaleString('pt-BR') : ''} · {cp.files?.length || 0} arquivos alterados</Text>
          </View>
          <SmallBtn icon="arrow-undo" label="Restaurar" disabled={busy} onPress={async () => {
            if (!(await confirmAsk('Restaurar checkpoint?', `Restaurar arquivos rastreados de "${cp.repo}" para "${cp.label}"? Um backup do estado atual será salvo antes.`, 'Restaurar'))) return;
            setBusy(true);
            try { await chatApi.undoRestore(cp.id); toast('Checkpoint restaurado!'); load(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
          }} />
        </View>
      ))}
    </Sheet>
  );
}

// ---------- texto selecionável ----------
export function SelectTextSheet({ text, onClose }: { text: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Sheet visible title="Selecionar texto" onClose={onClose}>
      <Text selectable style={{ color: theme.text, fontSize: 16, lineHeight: 23, paddingBottom: insets.bottom }}>{text}</Text>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12 },
  rowOn: { backgroundColor: theme.cardAlt },
  rowIc: { width: 26, alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: theme.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  sub: { color: theme.muted, fontSize: 12.5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.cardAlt, borderRadius: 12, paddingHorizontal: 12 },
  botChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.border, maxWidth: 180 },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.cardAlt },
  segOn: { backgroundColor: theme.accent },
  limitBox: { alignItems: 'center', gap: 6, padding: 14, borderRadius: 14, backgroundColor: theme.cardAlt },
  quote: { borderLeftWidth: 3, borderLeftColor: theme.accent, paddingLeft: 10 },
  cp: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, backgroundColor: theme.cardAlt },
});
