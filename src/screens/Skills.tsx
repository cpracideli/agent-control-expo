// Skills: habilidades reutilizáveis dos bots — listar, buscar, ver instruções, criar/editar/apagar, importar do GitHub e usar no chat.
// Deep link: /skills?id=SLUG (equivale a #/skills/SLUG).
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { theme } from '@/constants/theme';
import { Badge, ErrorLine, MenuRow, Sheet, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, mono, useToast } from '@/components/ops/kit';
import { ago, useAction, useLoad } from '@/lib/ops/util';
import { skillsApi } from '@/lib/skills/api';
import { SearchBox } from '@/components/memory/parts';
import { GithubImportSheet, SkillForm } from '@/components/skills/SkillForm';

export default function SkillsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function Inner() {
  const toast = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const skills = useLoad(() => skillsApi.list(), [], 30000);
  const bots = useLoad(() => skillsApi.bots(), []);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any>(null);
  const [ghOpen, setGhOpen] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const [busy, run] = useAction(toast);

  const all: any[] = Array.isArray(skills.data) ? skills.data : [];
  const list = all.filter((x) => !q.trim() || (x.name + ' ' + x.slug + ' ' + (x.description || '')).toLowerCase().includes(q.toLowerCase()));
  const sel = all.find((x) => x.slug === detail);

  // Deep link #/skills/SLUG
  useEffect(() => {
    const id = Array.isArray(params.id) ? params.id[0] : params.id;
    if (!id) return;
    setPendingLink(String(id));
    router.setParams({ id: '' } as any);
  }, [params.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pendingLink || !skills.data) return;
    if (all.some((x) => x.slug === pendingLink)) setDetail(pendingLink);
    else toast('Skill não encontrada.', 'err');
    setPendingLink(null);
  }, [pendingLink, skills.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const runInChat = async (sk: any) => {
    const c: any = await run('run' + sk.slug, () => skillsApi.newWeb({ bot: sk.bot || undefined, title: sk.name }));
    if (c?.id) {
      setDetail(null);
      router.push({ pathname: '/chat', params: { chat: String(c.id).replace(/^web:/, ''), prefill: '/' + sk.slug + ' ' } } as any);
    }
  };
  const removeSkill = async (sk: any) => {
    if (!(await confirmAsk(`Remover a skill "${sk.name}"?`, '', 'Remover'))) return;
    const r = await run('d' + sk.slug, () => skillsApi.remove(sk.slug), 'Removido');
    if (r) { setDetail(null); skills.reload(); }
  };
  const copySlug = async (sk: any) => { await Clipboard.setStringAsync('/' + sk.slug); haptic('select'); toast('Copiado'); };

  const header = (
    <View style={{ gap: 10, paddingBottom: 4 }}>
      <View style={kitStyles.row}>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800', flex: 1 }}>Skills ({list.length})</Text>
        <SmallBtn icon="download-outline" label="Do GitHub" onPress={() => setGhOpen(true)} />
        <SmallBtn variant="primary" icon="add" label="Nova skill" onPress={() => setForm({})} />
      </View>
      <Text style={kitStyles.muted}>Habilidades reutilizáveis que os bots seguem automaticamente ou quando você digita /slug no chat (web ou WhatsApp).</Text>
      <ErrorLine error={skills.error} onRetry={() => skills.reload()} />
      <SearchBox value={q} onChange={setQ} placeholder="Filtrar…" />
    </View>
  );

  const renderItem = ({ item: sk }: { item: any }) => (
    <Pressable onPress={() => setDetail(sk.slug)} onLongPress={() => { haptic('medium'); setDetail(sk.slug); }}
      style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]}>
      <View style={kitStyles.row}>
        <View style={s.ic}><Ionicons name="color-wand-outline" size={18} color={theme.accent} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={kitStyles.wrap}>
            <Text style={s.title} numberOfLines={1}>{sk.name}</Text>
            <Badge small>{'/' + sk.slug}</Badge>
          </View>
          <Text style={kitStyles.muted} numberOfLines={2}>{sk.description || 'Sem descrição'}</Text>
        </View>
      </View>
      <View style={kitStyles.wrap}>
        <Badge kind="info" small>{sk.botName || 'Todos os bots'}</Badge>
        <Badge small>{sk.source || 'manual'}</Badge>
        {sk.updated ? <Badge small>{ago(sk.updated)}</Badge> : null}
      </View>
      {sk.instructions ? <Text style={s.pre} numberOfLines={4}>{sk.instructions}</Text> : null}
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <FlatList
        data={list}
        keyExtractor={(x) => x.slug}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={skills.data ? <Text style={[kitStyles.muted, { textAlign: 'center', marginTop: 24 }]}>Nenhuma skill cadastrada ainda.</Text> : undefined}
        contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={skills.refreshing} onRefresh={() => { skills.refresh(); bots.reload(); }} tintColor={theme.accent} />}
      />

      <Sheet visible={Boolean(sel) && !form} full title={sel ? '/' + sel.slug : ''} onClose={() => setDetail(null)}>
        {sel ? (
          <>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <View style={[s.ic, { width: 56, height: 56, borderRadius: 16 }]}><Ionicons name="color-wand-outline" size={30} color={theme.accent} /></View>
              <Text style={{ color: theme.text, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>{sel.name}</Text>
              <Text style={[kitStyles.muted, { textAlign: 'center', fontSize: 14 }]}>{sel.description || 'Sem descrição'}</Text>
              <View style={[kitStyles.wrap, { justifyContent: 'center' }]}>
                <Badge kind="info">{sel.botName || 'Todos os bots'}</Badge>
                <Badge>{sel.source || 'manual'}</Badge>
                {sel.updated ? <Badge>{ago(sel.updated)}</Badge> : null}
              </View>
            </View>
            <MenuRow icon="chatbubble-ellipses-outline" label="Usar no chat" disabled={busy === 'run' + sel.slug} onPress={() => runInChat(sel)} />
            <MenuRow icon="copy-outline" label={'Copiar /' + sel.slug} onPress={() => copySlug(sel)} />
            <MenuRow icon="create-outline" label="Editar" onPress={() => setForm(sel)} />
            <MenuRow danger icon="trash-outline" label="Remover" disabled={busy === 'd' + sel.slug} onPress={() => removeSkill(sel)} />
            <Text style={s.preFull} selectable>{sel.instructions}</Text>
          </>
        ) : null}
      </Sheet>

      {form ? <SkillForm initial={form} bots={bots.data || []} onClose={() => setForm(null)} onSaved={() => skills.reload()} /> : null}
      {ghOpen ? <GithubImportSheet onClose={() => setGhOpen(false)} onImported={() => skills.reload()} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 12, gap: 8, borderRadius: 16, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  ic: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.accent + '22' },
  title: { color: theme.text, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  pre: { fontFamily: mono, fontSize: 12, color: theme.muted, backgroundColor: '#0a0f1d', padding: 8, borderRadius: 8 },
  preFull: { fontFamily: mono, fontSize: 12.5, color: theme.text, backgroundColor: '#0a0f1d', padding: 10, borderRadius: 10, lineHeight: 18 },
});
