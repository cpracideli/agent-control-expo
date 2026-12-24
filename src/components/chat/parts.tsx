// Partes de mensagem: avatar do bot, anexos (imagem/áudio/vídeo/arquivo), ferramentas, delegações e resumo de ligação.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SwipeDownDismiss } from '@/components/SwipeDownDismiss';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Directory, File as FsFile, Paths } from 'expo-file-system';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { authHeaders, getBaseUrl } from '@/lib/api';
import { useLinks } from '@/components/links/useLinks';
import { isHtml, isPdf, isTextLike } from '@/lib/artifacts/api';
import { chatApi, fileUrl, mediaSource, type Bot, type ChatFile, type Delegation, type Tool } from '@/lib/chat/bridge';
import { cycleRate, fmtClock, fmtSize, getRate, playUrl, seekTo, togglePause, usePlayState } from '@/lib/chat/media';
import { Badge, IconBtn, SmallBtn, usePreStyle, useToast, type IconName } from './kit';
import { Input } from '@/components/ui';

export const absUrl = (u?: string) =>
  !u ? '' : /^https?:|^data:/.test(u) ? u : getBaseUrl() + (u.startsWith('/') ? u : '/' + u);

export function BotAvatar({ bot, size = 30 }: { bot?: Bot | null; size?: number }) {
  const t = useTheme();
  const [err, setErr] = useState(false);
  useEffect(() => setErr(false), [bot?.avatar]);
  const c = bot?.color || t.accent;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c + '24',
        borderColor: c + '55',
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {bot?.avatar && !err ? (
        <Image
          source={mediaSource(absUrl(bot.avatar))}
          style={{ width: size, height: size }}
          onError={() => setErr(true)}
          contentFit="cover"
        />
      ) : bot?.emoji ? (
        <Text style={{ fontSize: size * 0.5 }}>{bot.emoji}</Text>
      ) : (
        <NativeIcon sf="sparkles" fallback="sparkles" size={size * 0.48} color={c} weight="semibold" />
      )}
    </View>
  );
}

export function copyText(text: string, toast: (t: string) => void) {
  Clipboard.setStringAsync(text || '')
    .then(() => {
      glassHaptic.light();
      toast('Copiado');
    })
    .catch(() => {});
}

// Baixa o arquivo (com authHeaders) e abre a folha de compartilhamento do sistema.
export async function openRemoteFile(url: string, name: string) {
  if (Platform.OS === 'web') {
    globalThis.open?.(url, '_blank');
    return;
  }
  const dir = new Directory(Paths.cache, 'chat-files');
  try {
    dir.create({ idempotent: true, intermediates: true });
  } catch {}
  const safe = (name || 'arquivo').replace(/[^\w.\-]+/g, '_');
  const dest = new FsFile(dir, Date.now() + '-' + safe);
  const f = await FsFile.downloadFileAsync(url, dest, { headers: authHeaders(), idempotent: true });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { dialogTitle: name });
}

function ImageViewer({ uri, onClose }: { uri: string; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <SwipeDownDismiss onClose={onClose} style={{ backgroundColor: 'rgba(0,0,0,0.94)' }}>
        <Pressable style={{ flex: 1, justifyContent: 'center' }} onPress={onClose}>
          <Image source={mediaSource(uri)} style={{ width: '100%', height: '80%' }} contentFit="contain" />
        </Pressable>
      </SwipeDownDismiss>
    </Modal>
  );
}

function VoiceNote({
  id,
  url,
  transcript,
  engine,
  pending,
  bot,
}: {
  id: string;
  url: string;
  transcript?: string;
  engine?: string;
  pending?: boolean;
  bot?: boolean;
}) {
  const t = useTheme();
  const st = usePlayState();
  const mine = st?.id === id ? st : null;
  const [, force] = useState(0);
  const [barW, setBarW] = useState(160);
  const dur = mine?.dur || 0;
  const pos = mine?.pos || 0;
  const onPlay = () => {
    glassHaptic.light();
    if (mine) togglePause();
    else playUrl(id, url);
  };
  return (
    <View
      style={[
        s.voice,
        {
          backgroundColor: bot ? t.sunken : t.card,
          borderColor: t.border,
        },
      ]}
    >
      <View style={s.row}>
        <Pressable
          onPress={onPlay}
          style={[s.vnPlay, { backgroundColor: t.accent }]}
          accessibilityLabel={mine?.playing ? 'Pausar' : 'Tocar'}
        >
          {mine?.loading ? (
            <ActivityIndicator size="small" color={t.accentText} />
          ) : (
            <NativeIcon
              sf={mine?.playing ? 'pause.fill' : 'play.fill'}
              fallback={mine?.playing ? 'pause' : 'play'}
              size={14}
              color={t.accentText}
            />
          )}
        </Pressable>
        <Pressable
          style={[s.vnBar, { backgroundColor: t.sunken }]}
          onLayout={(e) => setBarW(e.nativeEvent.layout.width || 160)}
          hitSlop={{ top: 12, bottom: 12 }}
          onPress={(e) => {
            if (mine && dur) {
              const x = (e.nativeEvent as any).locationX || 0;
              seekTo(Math.max(0, Math.min(1, x / barW)) * dur);
            }
          }}
        >
          <View
            style={[
              s.vnFill,
              {
                backgroundColor: t.accent,
                width: ((dur ? Math.min(1, pos / dur) * 100 : 0) + '%') as any,
              },
            ]}
          />
        </Pressable>
        <Text style={[s.vnTime, { color: t.muted }]}>{fmtClock(pos || dur || 0)}</Text>
        {mine ? (
          <Pressable
            onPress={() => {
              glassHaptic.selection();
              cycleRate();
              force((n) => n + 1);
            }}
          >
            <Text style={[s.rate, { color: t.accent }]}>{getRate()}x</Text>
          </Pressable>
        ) : null}
      </View>
      {transcript ? (
        <Text style={[s.vnText, { color: t.text }]}>
          {transcript}
          {engine ? <Text style={{ color: t.muted, fontSize: 11 }}> · {engine}</Text> : null}
        </Text>
      ) : pending ? (
        <View style={s.row}>
          <ActivityIndicator size="small" color={t.muted} />
          <Text style={[s.vnText, { color: t.muted }]}>Transcrevendo…</Text>
        </View>
      ) : null}
    </View>
  );
}

export function MessageFiles({
  files,
  transcript,
  engine,
  pending,
  bot,
  msgId,
}: {
  files?: ChatFile[];
  transcript?: string;
  engine?: string;
  pending?: boolean;
  bot?: boolean;
  msgId: string;
}) {
  const t = useTheme();
  const [view, setView] = useState('');
  const toast = useToast();
  const { openFile, viewer } = useLinks();
  if (!files?.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {files.map((f) => {
        const url = fileUrl(f.file);
        const type = f.type || '';
        if (type.startsWith('image/')) {
          return (
            <Pressable
              key={f.file}
              onPress={() => setView(url)}
              onLongPress={() => openRemoteFile(url, f.name).catch((e) => toast(e.message, 'err'))}
            >
              <Image
                source={mediaSource(url)}
                style={[s.img, { backgroundColor: t.sunken }]}
                contentFit="cover"
                transition={150}
              />
            </Pressable>
          );
        }
        if (type.startsWith('audio/') || f.voice) {
          const needsM4a =
            /\.(ogg|oga|opus|webm)$/i.test(f.name || '') || /audio\/(ogg|opus|webm)/i.test(type);
          const playable = needsM4a && Platform.OS !== 'android' ? url + '?as=m4a' : url;
          return (
            <VoiceNote
              key={f.file}
              id={msgId + ':' + f.file}
              url={playable}
              transcript={transcript}
              engine={engine}
              pending={pending}
              bot={bot}
            />
          );
        }
        const ext = (/\.([a-z0-9]{1,5})$/i.exec(f.name || '') || [])[1];
        const isVideo = type.startsWith('video/');
        return (
          <Pressable
            key={f.file}
            style={[s.file, { backgroundColor: t.sunken, borderColor: t.border }]}
            onPress={() => {
              // HTML, texto e PDF (só iOS) abrem dentro do app; o resto vai para o app do sistema.
              const a = { name: f.file, origName: f.name || f.file, type };
              if (isHtml(a) || isTextLike(a) || (isPdf(a) && Platform.OS === 'ios')) openFile(url, a.origName, type);
              else openRemoteFile(url, f.name).catch((e) => toast(e.message || 'Falha ao abrir', 'err'));
            }}
            onLongPress={() => openRemoteFile(url, f.name).catch((e) => toast(e.message || 'Falha ao abrir', 'err'))}
          >
            <NativeIcon
              sf={isVideo ? 'video' : 'doc.text'}
              fallback={isVideo ? 'videocam-outline' : 'document-text-outline'}
              size={20}
              color={t.accent}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }} numberOfLines={1}>
                {f.name}
              </Text>
              <Text style={{ color: t.muted, fontSize: 12 }}>
                {[ext && ext.toUpperCase(), f.size ? fmtSize(f.size) : ''].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <NativeIcon sf="arrow.down.circle" fallback="download-outline" size={18} color={t.muted} />
          </Pressable>
        );
      })}
      {view ? <ImageViewer uri={view} onClose={() => setView('')} /> : null}
      {viewer}
    </View>
  );
}

function Disclosure({
  summary,
  children,
  open: initial = false,
}: {
  summary: React.ReactNode;
  children: React.ReactNode;
  open?: boolean;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(initial);
  useEffect(() => {
    if (initial) setOpen(true);
  }, [initial]);
  return (
    <View style={[s.disc, { backgroundColor: t.sunken, borderColor: t.border }]}>
      <Pressable
        onPress={() => {
          glassHaptic.selection();
          setOpen((o) => !o);
        }}
        style={s.discHead}
      >
        <NativeIcon
          sf={open ? 'chevron.down' : 'chevron.right'}
          fallback={open ? 'chevron-down' : 'chevron-forward'}
          size={12}
          color={t.muted}
          weight="semibold"
        />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
          {summary}
        </View>
      </Pressable>
      {open ? <View style={{ gap: 8, paddingTop: 8 }}>{children}</View> : null}
    </View>
  );
}

const durLabel = (ms?: number) =>
  ms == null ? '' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s';

export function ToolList({ tools }: { tools?: Tool[] }) {
  const t = useTheme();
  const preStyle = usePreStyle();
  const toast = useToast();
  if (!tools?.length) return null;
  const errs = tools.filter((x) => x.isError).length;
  const running = tools.some((x) => x.result === undefined);
  return (
    <Disclosure
      summary={
        <>
          <NativeIcon sf="wrench.and.screwdriver" fallback="construct-outline" size={13} color={errs ? t.danger : t.ok} />
          <Text style={[s.discText, { color: t.muted }]} numberOfLines={2}>
            {tools.length === 1 ? '1 ferramenta' : tools.length + ' ferramentas'}:{' '}
            {[...new Set(tools.map((x) => x.name))].join(', ')}
          </Text>
          {running ? <ActivityIndicator size="small" color={t.accent} /> : null}
          {errs ? <Badge kind="err">{errs} com erro</Badge> : null}
        </>
      }
    >
      {tools.map((x, i) => (
        <View
          key={x.id || i}
          style={[
            s.tool,
            { backgroundColor: t.card, borderColor: x.isError ? t.danger : t.border },
          ]}
        >
          <View style={s.row}>
            <Text style={{ color: t.text, fontWeight: '600', flex: 1, fontSize: 13.5 }} numberOfLines={1}>
              {x.name}
            </Text>
            {x.result === undefined ? (
              <ActivityIndicator size="small" color={t.accent} />
            ) : (
              <Badge kind={x.isError ? 'err' : 'ok'}>
                {(x.isError ? 'erro' : 'ok') + (x.ms != null ? ' · ' + durLabel(x.ms) : '')}
              </Badge>
            )}
            {x.result !== undefined ? (
              <IconBtn
                icon="copy-outline"
                size={14}
                label="Copiar"
                color={t.muted}
                onPress={() => copyText(x.result || '', toast)}
              />
            ) : null}
          </View>
          {x.input ? (
            <Text style={preStyle} numberOfLines={8} selectable>
              {x.input}
            </Text>
          ) : null}
          {x.result !== undefined ? (
            <Text
              style={[preStyle, { color: x.isError ? t.danger : t.muted }]}
              numberOfLines={14}
              selectable
            >
              {x.result || '(vazio)'}
            </Text>
          ) : null}
        </View>
      ))}
    </Disclosure>
  );
}

export function DelegationList({
  delegations,
  botsById,
}: {
  delegations?: Delegation[];
  botsById: Record<string, Bot>;
}) {
  const t = useTheme();
  const preStyle = usePreStyle();
  const toast = useToast();
  if (!delegations?.length) return null;
  const errs = delegations.filter((x) => x.status === 'error').length;
  const running = delegations.find((x) => x.status === 'running');
  return (
    <Disclosure
      open={Boolean(running)}
      summary={
        <>
          <NativeIcon sf="person.2" fallback="people-outline" size={13} color={t.accent} />
          <Text style={[s.discText, { color: t.muted }]} numberOfLines={2}>
            {running
              ? `consultando ${running.botName || running.bot}…`
              : delegations.length === 1
                ? '1 consulta a bot'
                : delegations.length + ' consultas a bots'}
            : {[...new Set(delegations.map((x) => x.botName || x.bot))].join(', ')}
          </Text>
          {running ? <ActivityIndicator size="small" color={t.accent} /> : null}
          {errs ? <Badge kind="err">{errs} com erro</Badge> : null}
        </>
      }
    >
      {delegations.map((d, i) => {
        const caller = botsById[d.byBot || ''];
        const target = botsById[d.bot];
        const out = d.error || d.answer || '';
        return (
          <View
            key={d.id || i}
            style={[
              s.tool,
              { backgroundColor: t.card, borderColor: d.status === 'error' ? t.danger : t.border },
            ]}
          >
            <View style={s.row}>
              {caller ? <BotAvatar bot={caller} size={16} /> : null}
              <Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }} numberOfLines={1}>
                {caller?.name || d.byBot || 'Agente'}
              </Text>
              <NativeIcon sf="arrow.right" fallback="arrow-forward" size={11} color={t.muted} />
              {target ? <BotAvatar bot={target} size={16} /> : null}
              <Text style={{ color: t.text, fontWeight: '600', fontSize: 13, flex: 1 }} numberOfLines={1}>
                {target?.name || d.botName || d.bot}
              </Text>
              {d.ms ? <Text style={{ color: t.muted, fontSize: 11 }}>{durLabel(d.ms)}</Text> : null}
              {d.status === 'running' ? (
                <ActivityIndicator size="small" color={t.accent} />
              ) : out ? (
                <IconBtn
                  icon="copy-outline"
                  size={14}
                  label="Copiar"
                  color={t.muted}
                  onPress={() => copyText(out, toast)}
                />
              ) : null}
            </View>
            {d.question ? (
              <Text style={preStyle} numberOfLines={6} selectable>
                {d.question}
              </Text>
            ) : null}
            {d.status !== 'running' ? (
              <Text
                style={[preStyle, { color: d.status === 'error' ? t.danger : t.muted }]}
                numberOfLines={16}
                selectable
              >
                {out || '(vazio)'}
              </Text>
            ) : null}
          </View>
        );
      })}
    </Disclosure>
  );
}

// ---------- resumo pós-ligação (meta.card.type === 'call-summary') ----------
const fmtDur = (sec: number) => {
  const v = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  const r = v % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return r ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`;
  return `${r}s`;
};

const doneLabel = (id: string, done: any) =>
  id === 'ticket'
    ? done?.id
      ? `Ticket #${done.id}`
      : 'Ticket criado'
    : id === 'draft'
      ? done?.id
        ? `Rascunho #${done.id}`
        : 'Rascunho criado'
      : id === 'followup'
        ? 'Follow-up agendado'
        : 'Concluído';

const ACT_ICON: Record<string, IconName> = {
  ticket: 'checkbox-outline',
  draft: 'mail-outline',
  followup: 'calendar-outline',
};

export function CallSummaryCard({ card, onCardUpdate }: { card: any; onCardUpdate?: (c: any) => void }) {
  const t = useTheme();
  const toast = useToast();
  const [cur, setCur] = useState(card);
  const [busy, setBusy] = useState('');
  const [askTo, setAskTo] = useState<any>(null);
  const [to, setTo] = useState('');
  useEffect(() => setCur(card), [card]);
  if (!cur) return null;

  const src = cur.source === 'wacalls' ? 'WhatsApp' : cur.source === 'voice-live' ? 'Painel' : cur.source || '';
  const dir = cur.direction === 'outbound' ? 'Saída' : cur.direction === 'inbound' ? 'Recebida' : '';
  const meta = [src, dir !== src ? dir : '', cur.peer, cur.durationSec != null ? fmtDur(cur.durationSec) : '']
    .filter(Boolean)
    .join(' · ');

  const sec = (title: string, sf: any, fallback: IconName, items: any[]) =>
    items.length ? (
      <View style={{ gap: 3 }}>
        <View style={s.row}>
          <NativeIcon sf={sf} fallback={fallback} size={13} color={t.muted} />
          <Text style={{ color: t.muted, fontWeight: '700', fontSize: 12 }}>{title}</Text>
        </View>
        {items.map((it, i) => (
          <Text key={i} style={{ color: t.text, fontSize: 14, lineHeight: 20 }}>
            • {typeof it === 'string' ? it : it.text}
            {typeof it === 'object' && (it.owner || it.due) ? (
              <Text style={{ color: t.muted }}> {[it.owner, it.due].filter(Boolean).join(' · ')}</Text>
            ) : null}
          </Text>
        ))}
      </View>
    ) : null;

  const run = async (act: any, overrides: any = {}) => {
    if (act.disabled || busy) return;
    if (act.id === 'draft' && !String(overrides.to ?? act.prefill?.to ?? '').trim()) {
      setAskTo(act);
      return;
    }
    setBusy(act.id);
    try {
      const res = await chatApi.callSummaryAction(cur.summaryId, act.id, overrides);
      const next =
        res?.summary?.card || {
          ...cur,
          done: { ...(cur.done || {}), ...(res?.result ? { [act.id]: res.result } : {}) },
        };
      setCur(next);
      onCardUpdate?.(next);
      setAskTo(null);
      setTo('');
      toast(
        res?.alreadyDone
          ? 'Ação já realizada anteriormente'
          : act.id === 'draft'
            ? 'Rascunho criado na Inbox'
            : act.id === 'followup'
              ? 'Follow-up agendado'
              : 'Ação executada',
      );
    } catch (e: any) {
      toast(e.message || 'Erro ao executar ação', 'err');
    } finally {
      setBusy('');
    }
  };

  return (
    <View style={[s.card, { backgroundColor: t.sunken, borderColor: t.border }]}>
      <View style={s.row}>
        <NativeIcon
          sf={cur.direction === 'inbound' ? 'phone' : 'headphones'}
          fallback={cur.direction === 'inbound' ? 'call-outline' : 'headset-outline'}
          size={16}
          color={t.accent}
        />
        <Text style={{ color: t.text, fontWeight: '700', flex: 1, fontSize: 15 }}>
          {cur.title || 'Resumo da ligação'}
        </Text>
        {cur.fallback ? <Badge>Resumo básico</Badge> : null}
      </View>
      {meta ? <Text style={{ color: t.muted, fontSize: 12 }}>{meta}</Text> : null}
      {sec('Pontos-chave', 'list.bullet', 'list-outline', (cur.keyPoints || []).filter(Boolean))}
      {sec('Decisões', 'checkmark.circle', 'checkmark-done-outline', (cur.decisions || []).filter(Boolean))}
      {sec(
        'Próximos passos',
        'arrow.right',
        'arrow-forward-outline',
        (cur.nextSteps || []).filter((x: any) => x && (typeof x === 'string' || x.text)),
      )}
      {askTo ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: t.muted, fontSize: 12 }}>
            Destinatário ({askTo.prefill?.channel === 'email' ? 'e-mail' : 'WhatsApp'}):
          </Text>
          <Input
            value={to}
            onChangeText={setTo}
            autoFocus
            placeholder={askTo.prefill?.channel === 'email' ? 'nome@empresa.com' : '5511999998888'}
            keyboardType={askTo.prefill?.channel === 'email' ? 'email-address' : 'phone-pad'}
          />
          <View style={[s.row, { justifyContent: 'flex-end' }]}>
            <SmallBtn label="Cancelar" onPress={() => setAskTo(null)} />
            <SmallBtn
              label="Criar rascunho"
              variant="primary"
              disabled={!to.trim()}
              busy={busy === 'draft'}
              onPress={() => run(askTo, { to: to.trim() })}
            />
          </View>
        </View>
      ) : null}
      {(cur.actions || []).length ? (
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {(cur.actions || []).map((a: any) => {
            const done = (cur.done || {})[a.id];
            if (done) return <Badge key={a.id} kind="ok">{doneLabel(a.id, done)}</Badge>;
            return (
              <SmallBtn
                key={a.id}
                icon={ACT_ICON[a.id] || 'checkbox-outline'}
                label={a.label}
                disabled={a.disabled || Boolean(busy)}
                busy={busy === a.id}
                onPress={() => run(a)}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  img: { width: 220, height: 220, borderRadius: 16 },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 300,
  },
  voice: {
    gap: 6,
    padding: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 220,
    maxWidth: 300,
  },
  vnPlay: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  vnBar: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  vnFill: { height: 6 },
  vnTime: { fontSize: 12, fontVariant: ['tabular-nums'] },
  vnText: { fontSize: 14, lineHeight: 19 },
  rate: { fontWeight: '700', fontSize: 12 },
  disc: { borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7, borderWidth: StyleSheet.hairlineWidth },
  discHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  discText: { fontSize: 12.5, fontWeight: '500', flexShrink: 1 },
  tool: { gap: 6, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  card: { gap: 8, padding: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
});
