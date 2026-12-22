// Skills: habilidades reutilizáveis dos bots — listar, buscar, ver instruções, criar/editar/apagar, importar do GitHub e usar no chat.
// Deep link: /skills?id=SLUG (equivale a #/skills/SLUG).
import { withStagger } from '@/components/motion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Card, GlassPill, GroupedList, GroupedRow, SectionHeader } from '@/components/ui';
import { Badge, ErrorLine, Sheet, SmallBtn, ToastHost, confirmAsk, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import { useNavigateScreen } from '@/lib/ops/nav';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { skillsApi } from '@/lib/skills/api';
import { SearchBox } from '@/components/memory/parts';
import { GithubImportSheet, SkillForm } from '@/components/skills/SkillForm';

export default function SkillsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const router = useRouter();
  const navigateScreen = useNavigateScreen();
  const params = useLocalSearchParams<{ id?: string }>();
  const skills = useLoad(() => skillsApi.list(), [], 30000);
  const bots = useLoad(() => skillsApi.bots(), []);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any>(null);
  const [ghOpen, setGhOpen] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const [busy, run] = useAction(toast);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  const openAfterClose = useCallback((fn: () => void) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      fn();
    }, 300);
  }, []);

  const s = useMemo(
    () =>
      StyleSheet.create({
        ic: {
          width: 38,
          height: 38,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: t.accent + '1c',
        },
        heroIc: {
          width: 56,
          height: 56,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: t.accent + '1c',
        },
        title: {
          color: t.text,
          fontSize: 15.5,
          fontWeight: '700',
          flexShrink: 1,
          letterSpacing: -0.15,
        },
        pre: {
          fontFamily: mono,
          fontSize: 12,
          color: t.muted,
          backgroundColor: t.isDark ? t.cardAlt : t.sunken,
          padding: 10,
          borderRadius: 12,
        },
        preFull: {
          fontFamily: mono,
          fontSize: 12.5,
          color: t.text,
          backgroundColor: t.isDark ? t.cardAlt : t.sunken,
          padding: 12,
          borderRadius: 14,
          lineHeight: 18,
        },
      }),
    [t],
  );

  const all: any[] = Array.isArray(skills.data) ? skills.data : [];
  const list = all.filter((x) => !q.trim() || (x.name + ' ' + x.slug + ' ' + (x.description || '')).toLowerCase().includes(q.toLowerCase()));
  const sel = all.find((x) => x.slug === detail);

  // Deep link #/skills/SLUG
  useEffect(() => {
    const id = Array.isArray(params.id) ? params.id[0] : params.id;
    if (!id) return;
    const raf = requestAnimationFrame(() => {
      router.setParams({ id: '' } as any);
      setPendingLink(String(id));
    });
    return () => cancelAnimationFrame(raf);
  }, [params.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pendingLink || !skills.data) return;
    const found = all.some((x) => x.slug === pendingLink);
    const slug = pendingLink;
    const raf = requestAnimationFrame(() => {
      if (found) setDetail(slug);
      else toast('Skill não encontrada.', 'err');
      setPendingLink(null);
    });
    return () => cancelAnimationFrame(raf);
  }, [pendingLink, skills.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const runInChat = async (sk: any) => {
    const c: any = await run('run' + sk.slug, () => skillsApi.newWeb({ bot: sk.bot || undefined, title: sk.name }));
    if (c?.id) {
      setDetail(null);
      navigateScreen('chat', { chat: String(c.id).replace(/^web:/, ''), prefill: '/' + sk.slug + ' ' });
    }
  };
  const removeSkill = async (sk: any) => {
    if (!(await confirmAsk(`Remover a skill "${sk.name}"?`, '', 'Remover'))) return;
    const r = await run('d' + sk.slug, () => skillsApi.remove(sk.slug), 'Removido');
    if (r) { setDetail(null); skills.reload(); }
  };
  const copySlug = async (sk: any) => { await Clipboard.setStringAsync('/' + sk.slug); haptic.selection(); toast('Copiado'); };

  const header = (
    <View style={{ gap: 10, paddingBottom: 4 }}>
      <View style={kitStyles.row}>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.3, flex: 1 }}>
          Skills ({list.length})
        </Text>
        <GlassPill
          label="GitHub"
          icon={{ sf: 'arrow.down.circle', fallback: 'download-outline' }}
          onPress={() => setGhOpen(true)}
        />
        <SmallBtn variant="primary" icon="add" sf="plus" label="Nova" onPress={() => setForm({})} />
      </View>
      <Text style={ops.muted}>
        Habilidades reutilizáveis que os bots seguem automaticamente ou quando você digita /slug no chat (web ou WhatsApp).
      </Text>
      <ErrorLine error={skills.error} onRetry={() => skills.reload()} />
      <SearchBox value={q} onChange={setQ} placeholder="Filtrar…" />
      {list.length > 0 ? <SectionHeader first title={`Cadastradas (${list.length})`} /> : null}
    </View>
  );

  const renderItem = ({ item: sk }: { item: any }) => (
    <Pressable
      onPress={() => {
        haptic.selection();
        setDetail(sk.slug);
      }}
      onLongPress={() => {
        haptic.medium();
        setDetail(sk.slug);
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
    >
      <Card style={{ gap: 10 }}>
        <View style={kitStyles.row}>
          <View style={s.ic}>
            <NativeIcon sf="wand.and.stars" fallback="color-wand-outline" size={18} color={t.accent} weight="semibold" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={kitStyles.wrap}>
              <Text style={s.title} numberOfLines={1}>{sk.name}</Text>
              <Badge small>{'/' + sk.slug}</Badge>
            </View>
            <Text style={ops.muted} numberOfLines={2}>{sk.description || 'Sem descrição'}</Text>
          </View>
          <NativeIcon sf="chevron.right" fallback="chevron-forward" size={13} color={t.muted} weight="semibold" />
        </View>
        <View style={kitStyles.wrap}>
          <Badge kind="info" small>{sk.botName || 'Todos os bots'}</Badge>
          <Badge small>{sk.source || 'manual'}</Badge>
          {sk.updated ? <Badge small>{ago(sk.updated)}</Badge> : null}
        </View>
        {sk.instructions ? <Text style={s.pre} numberOfLines={4}>{sk.instructions}</Text> : null}
      </Card>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={list}
        keyExtractor={(x) => x.slug}
        renderItem={withStagger(renderItem)}
        ListHeaderComponent={header}
        ListEmptyComponent={skills.data ? <Text style={[ops.muted, { textAlign: 'center', marginTop: 24 }]}>Nenhuma skill cadastrada ainda.</Text> : undefined}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={skills.refreshing}
            onRefresh={() => { skills.refresh(); bots.reload(); }}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }
      />

      <Sheet visible={Boolean(sel)} full title={sel ? '/' + sel.slug : ''} onClose={() => setDetail(null)}>
        {sel ? (
          <>
            <View style={{ alignItems: 'center', gap: 6, paddingBottom: 4 }}>
              <View style={s.heroIc}>
                <NativeIcon sf="wand.and.stars" fallback="color-wand-outline" size={28} color={t.accent} weight="semibold" />
              </View>
              <Text style={{ color: t.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, textAlign: 'center' }}>
                {sel.name}
              </Text>
              <Text style={[ops.muted, { textAlign: 'center', fontSize: 14 }]}>
                {sel.description || 'Sem descrição'}
              </Text>
              <View style={[kitStyles.wrap, { justifyContent: 'center', marginTop: 2 }]}>
                <Badge kind="info">{sel.botName || 'Todos os bots'}</Badge>
                <Badge>{sel.source || 'manual'}</Badge>
                {sel.updated ? <Badge>{ago(sel.updated)}</Badge> : null}
              </View>
            </View>

            <GroupedList>
              <GroupedRow
                title="Usar no chat"
                icon={{ sf: 'bubble.left.and.bubble.right', fallback: 'chatbubble-ellipses-outline', color: t.accent }}
                disabled={busy === 'run' + sel.slug}
                onPress={() => runInChat(sel)}
              />
              <GroupedRow
                title={'Copiar /' + sel.slug}
                icon={{ sf: 'doc.on.doc', fallback: 'copy-outline', color: t.indigo }}
                onPress={() => copySlug(sel)}
              />
              <GroupedRow
                title="Editar"
                icon={{ sf: 'square.and.pencil', fallback: 'create-outline', color: t.warn }}
                onPress={() => {
                  const target = sel;
                  setDetail(null);
                  openAfterClose(() => setForm(target));
                }}
              />
              <GroupedRow
                title="Remover"
                destructive
                icon={{ sf: 'trash', fallback: 'trash-outline', color: t.danger }}
                disabled={busy === 'd' + sel.slug}
                onPress={() => removeSkill(sel)}
              />
            </GroupedList>

            <SectionHeader title="Instruções" />
            <Text style={s.preFull} selectable>{sel.instructions}</Text>
          </>
        ) : null}
      </Sheet>

      {form ? <SkillForm initial={form} bots={Array.isArray(bots.data) ? bots.data : []} onClose={() => setForm(null)} onSaved={() => skills.reload()} /> : null}
      {ghOpen ? <GithubImportSheet onClose={() => setGhOpen(false)} onImported={() => skills.reload()} /> : null}
    </View>
  );
}
