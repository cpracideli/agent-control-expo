// Partes de mensagem: avatar do bot, anexos (imagem/áudio/vídeo/arquivo), ferramentas, delegações e resumo de ligação.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, Modal } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Directory, File as FsFile, Paths } from 'expo-file-system';
import { theme } from '@/constants/theme';
import { authHeaders, getBaseUrl } from '@/lib/api';
import { chatApi, fileUrl, mediaSource, type Bot, type ChatFile, type Delegation, type Tool } from '@/lib/chat/bridge';
import { cycleRate, fmtClock, fmtSize, getRate, playUrl, seekTo, togglePause, usePlayState } from '@/lib/chat/media';
import { Badge, IconBtn, SmallBtn, kitStyles, useToast } from './kit';
import { Input } from '@/components/ui';

export const absUrl = (u?: string) => (!u ? '' : /^https?:|^data:/.test(u) ? u : getBaseUrl() + (u.startsWith('/') ? u : '/' + u));

export function BotAvatar({ bot, size = 30 }: { bot?: Bot | null; size?: number }) {
  const [err, setErr] = useState(false);
  useEffect(() => setErr(false), [bot?.avatar]);
  const c = bot?.color || '#8e8e93';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c + '33', borderColor: c + '66', borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {bot?.avatar && !err
        ? <Image source={mediaSource(absUrl(bot.avatar))} style={{ width: size, height: size }} onError={() => setErr(true)} contentFit="cover" />
        : bot?.emoji ? <Text style={{ fontSize: size * 0.5 }}>{bot.emoji}</Text> : <Ionicons name="sparkles" size={size * 0.5} color={theme.text} />}
    </View>
  );
}

export function copyText(text: string, toast: (t: string) => void) {
  Clipboard.setStringAsync(text || '').then(() => toast('Copiado')).catch(() => {});
}

// Baixa o arquivo (com o cookie de sessão) e abre a folha de compartilhamento do sistema.
export async function openRemoteFile(url: string, name: string) {
  if (Platform.OS === 'web') { globalThis.open?.(url, '_blank'); return; }
  const dir = new Directory(Paths.cache, 'chat-files');
  try { dir.create({ idempotent: true, intermediates: true }); } catch {}
  const safe = (name || 'arquivo').replace(/[^\w.\-]+/g, '_');
  const dest = new FsFile(dir, Date.now() + '-' + safe);
  const f = await FsFile.downloadFileAsync(url, dest, { headers: authHeaders(), idempotent: true });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { dialogTitle: name });
}

function ImageViewer({ uri, onClose }: { uri: string; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', justifyContent: 'center' }} onPress={onClose}>
        <Image source={mediaSource(uri)} style={{ width: '100%', height: '80%' }} contentFit="contain" />
      </Pressable>
    </Modal>
  );
}

function VoiceNote({ id, url, transcript, engine, pending, bot }: { id: string; url: string; transcript?: string; engine?: string; pending?: boolean; bot?: boolean }) {
  const st = usePlayState();
  const mine = st?.id === id ? st : null;
  const [, force] = useState(0);
  const [barW, setBarW] = useState(160);
  const dur = mine?.dur || 0, pos = mine?.pos || 0;
  const onPlay = () => { if (mine) togglePause(); else playUrl(id, url); };
  return (
    <View style={[s.voice, bot && { backgroundColor: theme.cardAlt }]}>
      <View style={s.row}>
        <Pressable onPress={onPlay} style={s.vnPlay} accessibilityLabel={mine?.playing ? 'Pausar' : 'Tocar'}>
          {mine?.loading ? <ActivityIndicator size="small" color={theme.accentText} /> : <Ionicons name={mine?.playing ? 'pause' : 'play'} size={16} color={theme.accentText} />}
        </Pressable>
        <Pressable style={s.vnBar} onLayout={(e) => setBarW(e.nativeEvent.layout.width || 160)} hitSlop={{ top: 12, bottom: 12 }}
          onPress={(e) => { if (mine && dur) { const x = (e.nativeEvent as any).locationX || 0; seekTo(Math.max(0, Math.min(1, x / barW)) * dur); } }}>
          <View style={[s.vnFill, { width: (dur ? Math.min(1, pos / dur) * 100 : 0) + '%' as any }]} />
        </Pressable>
        <Text style={s.vnTime}>{fmtClock(pos || dur || 0)}</Text>
        {mine ? <Pressable onPress={() => { cycleRate(); force((n) => n + 1); }}><Text style={s.rate}>{getRate()}x</Text></Pressable> : null}
      </View>
      {transcript ? <Text style={s.vnText}>{transcript}{engine ? <Text style={{ color: theme.muted, fontSize: 11 }}> · {engine}</Text> : null}</Text>
        : pending ? <View style={s.row}><ActivityIndicator size="small" color={theme.muted} /><Text style={[s.vnText, { color: theme.muted }]}>Transcrevendo…</Text></View> : null}
    </View>
  );
}

export function MessageFiles({ files, transcript, engine, pending, bot, msgId }: { files?: ChatFile[]; transcript?: string; engine?: string; pending?: boolean; bot?: boolean; msgId: string }) {
  const [view, setView] = useState('');
  const toast = useToast();
  if (!files?.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {files.map((f) => {
        const url = fileUrl(f.file);
        const type = f.type || '';
        if (type.startsWith('image/')) {
          return (
            <Pressable key={f.file} onPress={() => setView(url)} onLongPress={() => openRemoteFile(url, f.name).catch((e) => toast(e.message, 'err'))}>
              <Image source={mediaSource(url)} style={s.img} contentFit="cover" transition={150} />
            </Pressable>
          );
        }
        if (type.startsWith('audio/') || f.voice) {
          // ogg/webm não tocam no iOS: o servidor do painel transcodifica com ?as=m4a.
          const needsM4a = /\.(ogg|oga|opus|webm)$/i.test(f.name || '') || /audio\/(ogg|opus|webm)/i.test(type);
          const playable = needsM4a && Platform.OS !== 'android' ? url + '?as=m4a' : url;
          return <VoiceNote key={f.file} id={msgId + ':' + f.file} url={playable} transcript={transcript} engine={engine} pending={pending} bot={bot} />;
        }
        const ext = (/\.([a-z0-9]{1,5})$/i.exec(f.name || '') || [])[1];
        const isVideo = type.startsWith('video/');
        return (
          <Pressable key={f.file} style={s.file} onPress={() => openRemoteFile(url, f.name).catch((e) => toast(e.message || 'Falha ao abrir', 'err'))}>
            <Ionicons name={isVideo ? 'videocam-outline' : 'document-text-outline'} size={22} color={theme.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '600' }} numberOfLines={1}>{f.name}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{[ext && ext.toUpperCase(), f.size ? fmtSize(f.size) : ''].filter(Boolean).join(' · ')}</Text>
            </View>
            <Ionicons name="download-outline" size={18} color={theme.muted} />
          </Pressable>
        );
      })}
      {view ? <ImageViewer uri={view} onClose={() => setView('')} /> : null}
    </View>
  );
}

function Disclosure({ summary, children, open: initial = false }: { summary: React.ReactNode; children: React.ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(initial);
  useEffect(() => { if (initial) setOpen(true); }, [initial]);
  return (
    <View style={s.disc}>
      <Pressable onPress={() => setOpen((o) => !o)} style={s.discHead}>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={13} color={theme.muted} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>{summary}</View>
      </Pressable>
      {open ? <View style={{ gap: 8, paddingTop: 6 }}>{children}</View> : null}
    </View>
  );
}

const durLabel = (ms?: number) => (ms == null ? '' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s');

export function ToolList({ tools }: { tools?: Tool[] }) {
  const toast = useToast();
  if (!tools?.length) return null;
  const errs = tools.filter((x) => x.isError).length;
  const running = tools.some((x) => x.result === undefined);
  return (
    <Disclosure summary={<>
      <Ionicons name="construct-outline" size={13} color={theme.muted} />
      <Text style={s.discText} numberOfLines={2}>{tools.length === 1 ? '1 ferramenta' : tools.length + ' ferramentas'}: {[...new Set(tools.map((x) => x.name))].join(', ')}</Text>
      {running ? <ActivityIndicator size="small" color={theme.accent} /> : null}
      {errs ? <Badge kind="err">{errs} com erro</Badge> : null}
    </>}>
      {tools.map((x, i) => (
        <View key={x.id || i} style={[s.tool, x.isError && { borderColor: theme.danger }]}>
          <View style={s.row}>
            <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>{x.name}</Text>
            {x.result === undefined ? <ActivityIndicator size="small" color={theme.accent} /> : <Badge kind={x.isError ? 'err' : 'ok'}>{(x.isError ? 'erro' : 'ok') + (x.ms != null ? ' · ' + durLabel(x.ms) : '')}</Badge>}
            {x.result !== undefined ? <IconBtn icon="copy-outline" size={14} label="Copiar" color={theme.muted} onPress={() => copyText(x.result || '', toast)} /> : null}
          </View>
          {x.input ? <Text style={kitStyles.pre} numberOfLines={8} selectable>{x.input}</Text> : null}
          {x.result !== undefined ? <Text style={[kitStyles.pre, { color: x.isError ? theme.danger : '#cbd5e1' }]} numberOfLines={14} selectable>{x.result || '(vazio)'}</Text> : null}
        </View>
      ))}
    </Disclosure>
  );
}

export function DelegationList({ delegations, botsById }: { delegations?: Delegation[]; botsById: Record<string, Bot> }) {
  const toast = useToast();
  if (!delegations?.length) return null;
  const errs = delegations.filter((x) => x.status === 'error').length;
  const running = delegations.find((x) => x.status === 'running');
  return (
    <Disclosure open={Boolean(running)} summary={<>
      <Ionicons name="people-outline" size={13} color={theme.muted} />
      <Text style={s.discText} numberOfLines={2}>
        {running ? `consultando ${running.botName || running.bot}…` : delegations.length === 1 ? '1 consulta a bot' : delegations.length + ' consultas a bots'}: {[...new Set(delegations.map((x) => x.botName || x.bot))].join(', ')}
      </Text>
      {running ? <ActivityIndicator size="small" color={theme.accent} /> : null}
      {errs ? <Badge kind="err">{errs} com erro</Badge> : null}
    </>}>
      {delegations.map((d, i) => {
        const caller = botsById[d.byBot || ''];
        const target = botsById[d.bot];
        const out = d.error || d.answer || '';
        return (
          <View key={d.id || i} style={[s.tool, d.status === 'error' && { borderColor: theme.danger }]}>
            <View style={s.row}>
              {caller ? <BotAvatar bot={caller} size={16} /> : null}
              <Text style={{ color: theme.text, fontWeight: '700' }} numberOfLines={1}>{caller?.name || d.byBot || 'Agente'}</Text>
              <Ionicons name="arrow-forward" size={12} color={theme.muted} />
              {target ? <BotAvatar bot={target} size={16} /> : null}
              <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>{target?.name || d.botName || d.bot}</Text>
              {d.ms ? <Text style={{ color: theme.muted, fontSize: 11 }}>{durLabel(d.ms)}</Text> : null}
              {d.status === 'running' ? <ActivityIndicator size="small" color={theme.accent} /> : out ? <IconBtn icon="copy-outline" size={14} label="Copiar" color={theme.muted} onPress={() => copyText(out, toast)} /> : null}
            </View>
            {d.question ? <Text style={kitStyles.pre} numberOfLines={6} selectable>{d.question}</Text> : null}
            {d.status !== 'running' ? <Text style={[kitStyles.pre, { color: d.status === 'error' ? theme.danger : '#cbd5e1' }]} numberOfLines={16} selectable>{out || '(vazio)'}</Text> : null}
          </View>
        );
      })}
    </Disclosure>
  );
}

// ---------- resumo pós-ligação (meta.card.type === 'call-summary') ----------
const fmtDur = (sec: number) => {
  const v = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), r = v % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return r ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`;
  return `${r}s`;
};
const doneLabel = (id: string, done: any) => (id === 'ticket' ? (done?.id ? `Ticket #${done.id}` : 'Ticket criado') : id === 'draft' ? (done?.id ? `Rascunho #${done.id}` : 'Rascunho criado') : id === 'followup' ? 'Follow-up agendado' : 'Concluído');
const ACT_ICON: Record<string, any> = { ticket: 'checkbox-outline', draft: 'mail-outline', followup: 'calendar-outline' };

export function CallSummaryCard({ card, onCardUpdate }: { card: any; onCardUpdate?: (c: any) => void }) {
  const toast = useToast();
  const [cur, setCur] = useState(card);
  const [busy, setBusy] = useState('');
  const [askTo, setAskTo] = useState<any>(null);
  const [to, setTo] = useState('');
  useEffect(() => setCur(card), [card]);
  if (!cur) return null;
  const src = cur.source === 'wacalls' ? 'WhatsApp' : cur.source === 'voice-live' ? 'Painel' : cur.source || '';
  const dir = cur.direction === 'outbound' ? 'Saída' : cur.direction === 'inbound' ? 'Recebida' : '';
  const meta = [src, dir !== src ? dir : '', cur.peer, cur.durationSec != null ? fmtDur(cur.durationSec) : ''].filter(Boolean).join(' · ');
  const sec = (title: string, icon: any, items: any[]) => (items.length ? (
    <View style={{ gap: 3 }}>
      <View style={s.row}><Ionicons name={icon} size={13} color={theme.muted} /><Text style={{ color: theme.muted, fontWeight: '700', fontSize: 12 }}>{title}</Text></View>
      {items.map((it, i) => <Text key={i} style={{ color: theme.text }}>• {typeof it === 'string' ? it : it.text}{typeof it === 'object' && (it.owner || it.due) ? <Text style={{ color: theme.muted }}>  {[it.owner, it.due].filter(Boolean).join(' · ')}</Text> : null}</Text>)}
    </View>
  ) : null);
  const run = async (act: any, overrides: any = {}) => {
    if (act.disabled || busy) return;
    if (act.id === 'draft' && !String(overrides.to ?? act.prefill?.to ?? '').trim()) { setAskTo(act); return; }
    setBusy(act.id);
    try {
      const res = await chatApi.callSummaryAction(cur.summaryId, act.id, overrides);
      const next = res?.summary?.card || { ...cur, done: { ...(cur.done || {}), ...(res?.result ? { [act.id]: res.result } : {}) } };
      setCur(next); onCardUpdate?.(next); setAskTo(null); setTo('');
      toast(res?.alreadyDone ? 'Ação já realizada anteriormente' : act.id === 'draft' ? 'Rascunho criado na Inbox' : act.id === 'followup' ? 'Follow-up agendado' : 'Ação executada');
    } catch (e: any) { toast(e.message || 'Erro ao executar ação', 'err'); }
    finally { setBusy(''); }
  };
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Ionicons name={cur.direction === 'inbound' ? 'call-outline' : 'headset-outline'} size={16} color={theme.accent} />
        <Text style={{ color: theme.text, fontWeight: '800', flex: 1 }}>{cur.title || 'Resumo da ligação'}</Text>
        {cur.fallback ? <Badge>Resumo básico</Badge> : null}
      </View>
      {meta ? <Text style={{ color: theme.muted, fontSize: 12 }}>{meta}</Text> : null}
      {sec('Pontos-chave', 'list-outline', (cur.keyPoints || []).filter(Boolean))}
      {sec('Decisões', 'checkmark-done-outline', (cur.decisions || []).filter(Boolean))}
      {sec('Próximos passos', 'arrow-forward-outline', (cur.nextSteps || []).filter((x: any) => x && (typeof x === 'string' || x.text)))}
      {askTo ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.muted, fontSize: 12 }}>Destinatário ({askTo.prefill?.channel === 'email' ? 'e-mail' : 'WhatsApp'}):</Text>
          <Input value={to} onChangeText={setTo} autoFocus placeholder={askTo.prefill?.channel === 'email' ? 'nome@empresa.com' : '5511999998888'} keyboardType={askTo.prefill?.channel === 'email' ? 'email-address' : 'phone-pad'} />
          <View style={[s.row, { justifyContent: 'flex-end' }]}>
            <SmallBtn label="Cancelar" onPress={() => setAskTo(null)} />
            <SmallBtn label="Criar rascunho" variant="primary" disabled={!to.trim()} busy={busy === 'draft'} onPress={() => run(askTo, { to: to.trim() })} />
          </View>
        </View>
      ) : null}
      {(cur.actions || []).length ? (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {(cur.actions || []).map((a: any) => {
            const done = (cur.done || {})[a.id];
            if (done) return <Badge key={a.id} kind="ok">✓ {doneLabel(a.id, done)}</Badge>;
            return <SmallBtn key={a.id} icon={ACT_ICON[a.id] || 'checkbox-outline'} label={a.label} disabled={a.disabled || Boolean(busy)} busy={busy === a.id} onPress={() => run(a)} />;
          })}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  img: { width: 220, height: 220, borderRadius: 14, backgroundColor: theme.cardAlt },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: theme.cardAlt, maxWidth: 300 },
  voice: { gap: 6, padding: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', minWidth: 220, maxWidth: 300 },
  vnPlay: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' },
  vnBar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  vnFill: { height: 6, backgroundColor: theme.accent },
  vnTime: { color: theme.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  vnText: { color: theme.text, fontSize: 14 },
  rate: { color: theme.accent, fontWeight: '800', fontSize: 12 },
  disc: { backgroundColor: theme.bg, borderRadius: 10, padding: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  discHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  discText: { color: theme.muted, fontSize: 12.5, flexShrink: 1 },
  tool: { gap: 6, padding: 8, borderRadius: 10, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  card: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: theme.cardAlt, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
});
