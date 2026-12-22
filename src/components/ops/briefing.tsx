// Briefing Diário (Página Viva "briefing-diario"): resumo do dia + áudio (podcast) do briefing.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File as FsFile, Paths } from 'expo-file-system';
import { theme } from '@/constants/theme';
import { authHeaders, getBaseUrl } from '@/lib/api';
import { BRIEFING_PAGE_ID, ops } from '@/lib/ops/bridge';
import { hhmm, localDay, mmss } from '@/lib/ops/util';
import { Badge, Empty, Section, SmallBtn, Skeleton, kitStyles, useToast } from './kit';

// Resolve a fonte tocável: URL remota (com cookie) ou data URL gravada em arquivo temporário (nativo não toca data: de forma confiável).
function resolveSource(p: any): { uri: string; headers?: Record<string, string> } | null {
  if (p?.audioDataUrl) {
    const m = /^data:([^;,]+)[^,]*;base64,(.*)$/s.exec(p.audioDataUrl);
    if (Platform.OS === 'web' || !m) return { uri: p.audioDataUrl };
    const ext = /wav/.test(m[1]) ? 'wav' : /mp4|m4a|aac/.test(m[1]) ? 'm4a' : /ogg|opus/.test(m[1]) ? 'ogg' : 'mp3';
    const f = new FsFile(Paths.cache, 'briefing-audio.' + ext);
    try { if (f.exists) f.delete(); f.create(); f.write(m[2], { encoding: 'base64' }); } catch { return null; }
    return { uri: f.uri };
  }
  if (p?.audioUrl) {
    const u = /^https?:/.test(p.audioUrl) ? p.audioUrl : getBaseUrl() + (p.audioUrl.startsWith('/') ? '' : '/') + p.audioUrl;
    return { uri: u, headers: u.startsWith(getBaseUrl()) ? authHeaders() : undefined };
  }
  return null;
}

function AudioBar({ podcast }: { podcast: any }) {
  const toast = useToast();
  const player = useRef<AudioPlayer | null>(null);
  const sub = useRef<{ remove: () => void } | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState<number>(podcast?.durationSec || 0);
  const [speed, setSpeed] = useState(1);
  const [barW, setBarW] = useState(160);
  const has = Boolean(podcast?.audioDataUrl || podcast?.audioUrl);
  useEffect(() => () => { try { sub.current?.remove(); player.current?.pause(); player.current?.remove(); } catch {} }, []);
  if (!has) return null;
  const ensure = async () => {
    if (player.current) return player.current;
    setLoading(true);
    try {
      await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
      const src = resolveSource(podcast);
      if (!src) throw new Error('Áudio indisponível');
      const p = createAudioPlayer(src);
      player.current = p;
      sub.current = p.addListener('playbackStatusUpdate', (st) => {
        setPlaying(st.playing); setPos(st.currentTime);
        if (st.duration && Number.isFinite(st.duration)) setDur(st.duration);
        if (st.didJustFinish) { setPlaying(false); setPos(0); p.seekTo(0); }
      });
      return p;
    } finally { setLoading(false); }
  };
  const toggle = async () => {
    try { const p = await ensure(); if (p.playing) p.pause(); else p.play(); }
    catch (e: any) { toast(e?.message || 'Não foi possível tocar o áudio', 'err'); }
  };
  const cycle = () => {
    const next = ({ 1: 1.25, 1.25: 1.5, 1.5: 2, 2: 1 } as Record<number, number>)[speed] || 1;
    setSpeed(next); try { player.current?.setPlaybackRate(next); } catch {}
  };
  const pct = dur ? Math.min(100, (pos / dur) * 100) : 0;
  return (
    <View style={s.audio}>
      <Pressable onPress={toggle} style={s.play} accessibilityLabel={playing ? 'Pausar áudio do briefing' : 'Ouvir briefing em áudio'}>
        {loading ? <ActivityIndicator size="small" color={theme.accentText} /> : <Ionicons name={playing ? 'pause' : 'play'} size={16} color={theme.accentText} />}
      </Pressable>
      <Pressable style={{ flex: 1, paddingVertical: 10 }} onLayout={(e) => setBarW(e.nativeEvent.layout.width || 160)}
        onPress={(e) => { const x = (e.nativeEvent as any).locationX || 0; if (player.current && dur) { const t = Math.max(0, Math.min(1, x / barW)) * dur; player.current.seekTo(t); setPos(t); } }}>
        <View style={s.track}><View style={[s.fill, { width: (pct + '%') as any }]} /></View>
      </Pressable>
      <Text style={s.time}>{mmss(pos)} / {mmss(dur)}</Text>
      <Pressable onPress={cycle} hitSlop={8}><Text style={s.spd}>{speed}x</Text></Pressable>
    </View>
  );
}

export default function BriefingBlock({ ld, schedules, onReload }: { ld: { data: any; loading: boolean }; schedules?: any[]; onReload: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const d = ld.data;
  if (ld.loading && !d) return <Skeleton rows={2} height={64} />;
  const today = d?.date === localDay();
  const sched = (Array.isArray(schedules) ? schedules : []).find((x) => /briefing/i.test(String(x.description || '') + ' ' + String(x.prompt || '').slice(0, 300)));
  const openPage = () => router.push({ pathname: '/dashboards', params: { id: BRIEFING_PAGE_ID } } as any);
  if (!today) {
    return (
      <Section icon="sunny-outline" title="Briefing Diário" right={sched?.cron ? <Badge>{sched.cron.split(' ').slice(0, 2).reverse().map((x: string) => x.padStart(2, '0')).join(':')}</Badge> : undefined}>
        <Empty icon="sunny-outline" tone="info" title="Briefing de hoje ainda não gerado"
          text={sched ? 'Gere agora o resumo com e-mails, WhatsApp, notícias e repositórios em alta, em texto e áudio.' : 'Ative o Briefing Diário para receber um resumo do dia em texto e áudio.'}>
          <View style={[kitStyles.wrap, { justifyContent: 'center' }]}>
            {sched
              ? <SmallBtn variant="primary" icon="flash" label="Gerar briefing agora" busy={busy} onPress={async () => {
                setBusy(true);
                try { await ops.runSchedule(sched.id); toast('Gerando o briefing…'); setTimeout(onReload, 15000); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
              }} />
              : <SmallBtn variant="primary" icon="add" label="Ativar briefing" onPress={() => router.push('/schedules' as any)} />}
            {d?.date ? <SmallBtn icon="eye-outline" label="Ver o último" onPress={openPage} /> : null}
          </View>
        </Empty>
      </Section>
    );
  }
  const crit: any[] = Array.isArray(d.critical) ? d.critical : [];
  const news: any[] = Array.isArray(d.news) ? d.news : [];
  const repos: any[] = Array.isArray(d.repos) ? d.repos : [];
  const more = (n: number) => (n > 1 ? ` (+${n - 1})` : '');
  const dateLabel = new Date(d.date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });
  const bullets: { icon: any; title: string; text: string }[] = [
    { icon: 'alert-circle-outline', title: 'Crítico', text: crit.length ? crit.slice(0, 2).map((c) => c.title).join(' · ') + more(crit.length - 1) : 'Nada crítico hoje.' },
    { icon: 'newspaper-outline', title: 'Tech & IA', text: news.length ? news[0].title + more(news.length) : 'Sem novidades relevantes.' },
    { icon: 'star-outline', title: 'Repos em alta', text: repos.length ? repos[0].repo + (repos[0].desc ? ' — ' + repos[0].desc : '') + more(repos.length) : 'Sem repositórios novos.' },
  ];
  return (
    <View style={s.hero}>
      <View style={kitStyles.wrap}>
        <View style={s.heroIc}><Ionicons name="sunny" size={18} color="#04121f" /></View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <View style={kitStyles.wrap}><Text style={s.heroTitle}>Briefing Diário</Text><Badge kind="ok">{'Pronto' + (d.generatedAt ? ' · ' + hhmm(d.generatedAt) : '')}</Badge></View>
          <Text style={kitStyles.muted} numberOfLines={2}>{dateLabel}{d.summary ? ' · ' + d.summary : ''}</Text>
        </View>
        <SmallBtn icon="eye-outline" label="Ler completo" onPress={openPage} />
      </View>
      <View style={{ gap: 8 }}>
        {bullets.map((b) => (
          <View key={b.title} style={s.bullet}>
            <View style={kitStyles.row}><Ionicons name={b.icon} size={13} color={theme.accent} /><Text style={s.bTitle}>{b.title}</Text></View>
            <Text style={{ color: theme.text, fontSize: 13.5 }} numberOfLines={3}>{b.text}</Text>
          </View>
        ))}
      </View>
      <AudioBar podcast={d.podcast} />
    </View>
  );
}

const s = StyleSheet.create({
  hero: { gap: 12, padding: 14, borderRadius: 18, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.accent + '55' },
  heroIc: { width: 34, height: 34, borderRadius: 10, backgroundColor: theme.warn, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: theme.text, fontWeight: '800', fontSize: 16 },
  bullet: { gap: 3, padding: 10, borderRadius: 12, backgroundColor: theme.card },
  bTitle: { color: theme.muted, fontWeight: '800', fontSize: 11.5, textTransform: 'uppercase', letterSpacing: 0.4 },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 14, backgroundColor: theme.card },
  play: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: theme.border, overflow: 'hidden' },
  fill: { height: 5, backgroundColor: theme.accent },
  time: { color: theme.muted, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  spd: { color: theme.accent, fontWeight: '800', fontSize: 12 },
});
