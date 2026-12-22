// Briefing Diário (Página Viva "briefing-diario"): resumo do dia + áudio (podcast) do briefing.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File as FsFile, Paths } from 'expo-file-system';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic, type IoniconsName } from '@/components/glass';
import { Card, GlassPill } from '@/components/ui';
import { authHeaders, getBaseUrl } from '@/lib/api';
import { BRIEFING_PAGE_ID, ops } from '@/lib/ops/bridge';
import { useNavigateScreen } from '@/lib/ops/nav';
import { hhmm, localDay, mmss } from '@/lib/ops/util';
import { Badge, Empty, Section, Skeleton, SmallBtn, kitStyles, useOpsStyles, useToast } from './kit';

// Resolve a fonte tocável: URL remota (com authHeaders) ou data URL gravada em arquivo temporário.
async function resolveSource(p: any): Promise<{ uri: string; headers?: Record<string, string> } | null> {
  if (p?.audioDataUrl) {
    const m = /^data:([^;,]+)[^,]*;base64,(.*)$/s.exec(p.audioDataUrl);
    if (Platform.OS === 'web' || !m) return { uri: p.audioDataUrl };
    const ext = /wav/.test(m[1]) ? 'wav' : /mp4|m4a|aac/.test(m[1]) ? 'm4a' : /ogg|opus/.test(m[1]) ? 'ogg' : 'mp3';
    const f = new FsFile(Paths.cache, 'briefing-audio.' + ext);
    try {
      if (f.exists) f.delete();
      f.create();
      await f.write(m[2], { encoding: 'base64' });
    } catch {
      return null;
    }
    return { uri: f.uri };
  }
  if (p?.audioUrl) {
    const u = /^https?:/.test(p.audioUrl)
      ? p.audioUrl
      : getBaseUrl() + (p.audioUrl.startsWith('/') ? '' : '/') + p.audioUrl;
    return { uri: u, headers: u.startsWith(getBaseUrl()) ? authHeaders() : undefined };
  }
  return null;
}

function AudioBar({ podcast }: { podcast: any }) {
  const t = useTheme();
  const toast = useToast();
  const player = useRef<AudioPlayer | null>(null);
  const sub = useRef<{ remove: () => void } | null>(null);
  const inFlightRef = useRef<Promise<AudioPlayer | null> | null>(null);
  const genRef = useRef(0);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState<number>(podcast?.durationSec || 0);
  const [speed, setSpeed] = useState(1);
  const [barW, setBarW] = useState(160);
  const audioUrl = podcast?.audioUrl || '';
  const audioDataUrl = podcast?.audioDataUrl || '';
  const durationSec = podcast?.durationSec || 0;
  const sourceKey = `${audioUrl}|${audioDataUrl}`;
  const [prevSourceKey, setPrevSourceKey] = useState(sourceKey);
  if (prevSourceKey !== sourceKey) {
    setPrevSourceKey(sourceKey);
    setLoading(false);
    setPlaying(false);
    setPos(0);
    setDur(durationSec);
  }
  const has = Boolean(audioDataUrl || audioUrl);

  // Limpa e recria player sempre que a fonte do podcast mudar ou ao desmontar.
  useEffect(() => {
    genRef.current += 1;
    inFlightRef.current = null;
    try {
      sub.current?.remove();
      player.current?.pause();
      player.current?.remove();
    } catch {}
    sub.current = null;
    player.current = null;

    return () => {
      genRef.current += 1;
      inFlightRef.current = null;
      try {
        sub.current?.remove();
        player.current?.pause();
        player.current?.remove();
      } catch {}
      sub.current = null;
      player.current = null;
    };
  }, [sourceKey]);

  if (!has) return null;

  const ensure = async (): Promise<AudioPlayer | null> => {
    if (player.current) return player.current;
    if (inFlightRef.current) return inFlightRef.current;

    const myGen = genRef.current;
    let task: Promise<AudioPlayer | null> | null = null;
    task = (async () => {
      setLoading(true);
      try {
        await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
        const src = await resolveSource(podcast);
        if (genRef.current !== myGen) return null;
        if (!src) throw new Error('Áudio indisponível');
        const p = createAudioPlayer(src);
        if (genRef.current !== myGen) {
          try { p.remove(); } catch {}
          return null;
        }
        player.current = p;
        sub.current = p.addListener('playbackStatusUpdate', (st: any) => {
          if (genRef.current !== myGen) return;
          if (st?.error) {
            setLoading(false);
            setPlaying(false);
            toast(typeof st.error === 'string' ? st.error : 'Falha na reprodução do áudio', 'err');
            return;
          }
          setPlaying(Boolean(st.playing));
          setPos(Number.isFinite(st.currentTime) ? st.currentTime : 0);
          if (st.duration && Number.isFinite(st.duration)) setDur(st.duration);
          if (st.didJustFinish) {
            setPlaying(false);
            setPos(0);
            Promise.resolve(p.seekTo(0)).catch(() => {});
          }
        });
        return p;
      } finally {
        if (genRef.current === myGen) setLoading(false);
        if (inFlightRef.current === task) inFlightRef.current = null;
      }
    })();

    inFlightRef.current = task;
    return task;
  };

  const toggle = async () => {
    glassHaptic.light();
    try {
      const p = await ensure();
      if (!p) return;
      if (p.playing) p.pause();
      else p.play();
    } catch (e: any) {
      toast(e?.message || 'Não foi possível tocar o áudio', 'err');
    }
  };

  const cycle = () => {
    glassHaptic.selection();
    const next = ({ 1: 1.25, 1.25: 1.5, 1.5: 2, 2: 1 } as Record<number, number>)[speed] || 1;
    setSpeed(next);
    try {
      player.current?.setPlaybackRate(next);
    } catch {}
  };

  const pct = dur ? Math.min(100, (pos / dur) * 100) : 0;

  return (
    <View style={[s.audio, { backgroundColor: t.sunken }]}>
      <Pressable
        onPress={toggle}
        style={[s.play, { backgroundColor: t.accent }]}
        accessibilityLabel={playing ? 'Pausar áudio do briefing' : 'Ouvir briefing em áudio'}
      >
        {loading ? (
          <ActivityIndicator size="small" color={t.accentText} />
        ) : (
          <NativeIcon
            sf={playing ? 'pause.fill' : 'play.fill'}
            fallback={playing ? 'pause' : 'play'}
            size={15}
            color={t.accentText}
          />
        )}
      </Pressable>
      <Pressable
        style={{ flex: 1, paddingVertical: 10 }}
        onLayout={(e) => setBarW(e.nativeEvent.layout.width || 160)}
        onPress={(e) => {
          const x = (e.nativeEvent as any).locationX || 0;
          if (player.current && dur) {
            const tm = Math.max(0, Math.min(1, x / barW)) * dur;
            Promise.resolve(player.current.seekTo(tm)).catch(() => {});
            setPos(tm);
          }
        }}
      >
        <View style={[s.track, { backgroundColor: t.border }]}>
          <View style={[s.fill, { backgroundColor: t.accent, width: (pct + '%') as any }]} />
        </View>
      </Pressable>
      <Text style={[s.time, { color: t.muted }]}>
        {mmss(pos)} / {mmss(dur)}
      </Text>
      <Pressable onPress={cycle} hitSlop={8}>
        <Text style={[s.spd, { color: t.accent }]}>{speed}x</Text>
      </Pressable>
    </View>
  );
}

function cronTimeBadge(cron?: unknown): string | null {
  const m = /^\s*(\d{1,2})\s+(\d{1,2})\b/.exec(String(cron || ''));
  if (!m) return null;
  const min = Number(m[1]);
  const hour = Number(m[2]);
  if (min > 59 || hour > 23) return null;
  return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export default function BriefingBlock({
  ld,
  schedules,
  onReload,
}: {
  ld: { data: any; loading: boolean };
  schedules?: any[];
  onReload: () => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const [busy, setBusy] = useState(false);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const d = ld.data;

  useEffect(
    () => () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    },
    [],
  );

  if (ld.loading && !d) return <Skeleton rows={2} height={64} />;
  const dayStr = String(d?.date || '').slice(0, 10);
  const today = Boolean(dayStr) && dayStr === localDay();
  const sched = (Array.isArray(schedules) ? schedules : []).find((x) =>
    /briefing/i.test(String(x?.description || '') + ' ' + String(x?.prompt || '').slice(0, 300)),
  );
  const schedTime = cronTimeBadge(sched?.cron);
  const openPage = () => navigateScreen('dashboards', { id: BRIEFING_PAGE_ID });

  if (!today) {
    return (
      <Section
        icon="sunny-outline"
        title="Briefing Diário"
        right={schedTime ? <Badge>{schedTime}</Badge> : undefined}
      >
        <Empty
          icon="sunny-outline"
          tone="info"
          title="Briefing de hoje ainda não gerado"
          text={
            sched
              ? 'Gere agora o resumo com e-mails, WhatsApp, notícias e repositórios em alta, em texto e áudio.'
              : 'Ative o Briefing Diário para receber um resumo do dia em texto e áudio.'
          }
        >
          <View style={[kitStyles.wrap, { justifyContent: 'center', marginTop: 4 }]}>
            {sched ? (
              <SmallBtn
                variant="primary"
                icon="flash"
                label="Gerar briefing agora"
                busy={busy}
                onPress={async () => {
                  setBusy(true);
                  try {
                    await ops.runSchedule(sched.id);
                    toast('Gerando o briefing…');
                    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
                    reloadTimerRef.current = setTimeout(() => {
                      reloadTimerRef.current = null;
                      onReload();
                    }, 15000);
                  } catch (e: any) {
                    toast(e.message, 'err');
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            ) : (
              <SmallBtn
                variant="primary"
                icon="add"
                label="Ativar briefing"
                onPress={() => navigateScreen('schedules')}
              />
            )}
            {dayStr ? <SmallBtn icon="eye-outline" label="Ver o último" onPress={openPage} /> : null}
          </View>
        </Empty>
      </Section>
    );
  }

  const crit: any[] = Array.isArray(d?.critical) ? d.critical : [];
  const news: any[] = Array.isArray(d?.news) ? d.news : [];
  const repos: any[] = Array.isArray(d?.repos) ? d.repos : [];
  const cards: any[] = Array.isArray(d?.cards) ? d.cards : [];
  const more = (n: number) => (n > 1 ? ` (+${n - 1})` : '');
  const parsedDate = new Date(dayStr + 'T12:00:00');
  const dateLabel = Number.isNaN(parsedDate.getTime())
    ? dayStr
    : parsedDate.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
      });

  const hasStructured = crit.length > 0 || news.length > 0 || repos.length > 0;
  const bullets: { sf: SFSymbol; fallback: IoniconsName; color: string; title: string; text: string }[] =
    !hasStructured && cards.length > 0
      ? cards.slice(0, 4).map((card, idx) => ({
          sf: 'sparkles' as SFSymbol,
          fallback: 'sparkles-outline' as IoniconsName,
          color: t.accent,
          title: String(card?.title ?? `Resumo ${idx + 1}`),
          text: String(card?.body ?? ''),
        }))
      : [
          {
            sf: 'exclamationmark.circle.fill',
            fallback: 'alert-circle-outline',
            color: crit.length ? t.danger : t.ok,
            title: 'Crítico',
            text: crit.length
              ? crit
                  .slice(0, 2)
                  .map((c) => String(c?.title ?? String(c ?? '')))
                  .filter(Boolean)
                  .join(' · ') + more(crit.length - 1)
              : 'Nada crítico hoje.',
          },
          {
            sf: 'newspaper.fill',
            fallback: 'newspaper-outline',
            color: t.accent,
            title: 'Tech & IA',
            text: news.length
              ? String(news[0]?.title ?? String(news[0] ?? '')) + more(news.length)
              : 'Sem novidades relevantes.',
          },
          {
            sf: 'star.fill',
            fallback: 'star-outline',
            color: t.warn,
            title: 'Repos em alta',
            text: repos.length
              ? String(repos[0]?.repo ?? repos[0]?.title ?? String(repos[0] ?? '')) +
                (repos[0]?.desc ? ' — ' + String(repos[0].desc) : '') +
                more(repos.length)
              : 'Sem repositórios novos.',
          },
        ];

  return (
    <Card style={{ gap: 12, borderColor: t.accent + '44' }}>
      <View style={kitStyles.wrap}>
        <View style={[s.heroIc, { backgroundColor: t.warn }]}>
          <NativeIcon sf="sun.max.fill" fallback="sunny" size={18} color="#ffffff" weight="semibold" />
        </View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <View style={kitStyles.wrap}>
            <Text style={[s.heroTitle, { color: t.text }]}>Briefing Diário</Text>
            <Badge kind="ok">{'Pronto' + (d?.generatedAt ? ' · ' + hhmm(d.generatedAt) : '')}</Badge>
          </View>
          <Text style={opsStyles.muted} numberOfLines={2}>
            {dateLabel}
            {d?.summary ? ' · ' + String(d.summary) : ''}
          </Text>
        </View>
        <GlassPill
          label="Ler completo"
          icon={{ sf: 'eye', fallback: 'eye-outline' }}
          onPress={openPage}
          style={{ minHeight: 34, paddingHorizontal: 12, paddingVertical: 6 }}
        />
      </View>
      <View style={{ gap: 8 }}>
        {bullets.map((b, i) => (
          <View key={b.title + '#' + i} style={[s.bullet, { backgroundColor: t.sunken }]}>
            <View style={kitStyles.row}>
              <NativeIcon sf={b.sf} fallback={b.fallback} size={13} color={b.color} />
              <Text style={[s.bTitle, { color: t.muted }]}>{b.title}</Text>
            </View>
            <Text style={{ color: t.text, fontSize: 13.5, lineHeight: 19 }} numberOfLines={3}>
              {b.text}
            </Text>
          </View>
        ))}
      </View>
      <AudioBar podcast={d?.podcast} />
    </Card>
  );
}

const s = StyleSheet.create({
  heroIc: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontWeight: '700', fontSize: 16, letterSpacing: -0.2 },
  bullet: { gap: 4, padding: 11, borderRadius: 14 },
  bTitle: { fontWeight: '700', fontSize: 11.5, textTransform: 'uppercase', letterSpacing: 0.4 },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, borderRadius: 16 },
  play: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 5 },
  time: { fontSize: 11.5, fontVariant: ['tabular-nums'] },
  spd: { fontWeight: '700', fontSize: 12 },
});
