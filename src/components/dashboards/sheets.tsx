// Folhas da tela de Páginas: formulário (criar/editar), histórico de versões e dados persistentes do Mini-App.
import React, { useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { Card } from '@/components/ui';
import { pagesApi, type PageItem } from '@/lib/dashboards/api';
import { SAMPLE_HTML } from '@/lib/dashboards/templates';
import { dateTime, useAction, useLoad } from '@/lib/ops/util';
import { Badge, ErrorLine, Label, Sheet, Skeleton, SmallBtn, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import BotPicker from '@/components/bots/BotPicker';

export function PageForm({ initial, bots, onClose, onSaved }: { initial: Partial<PageItem>; bots: any[]; onClose: () => void; onSaved: (r: any) => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const editing = Boolean(initial?.id);
  const full = useLoad(editing ? () => pagesApi.get(initial.id!) : null, [initial?.id]);
  const [f, setF] = useState({
    title: initial?.title || '',
    description: initial?.description || '',
    bot: initial?.bot || 'default',
    public: Boolean(initial?.public),
    html: (initial?.html || (editing ? null : SAMPLE_HTML)) as string | null,
  });
  const [busy, run] = useAction(toast);
  const htmlVal = f.html ?? full.data?.html ?? '';
  const codeInput = [ops.input, { fontFamily: mono, fontSize: 12.5, minHeight: 260, textAlignVertical: 'top' as const }];

  const submit = async () => {
    if (!f.title.trim()) return toast('Informe o título', 'err');
    if (!htmlVal.trim()) return toast('O código HTML é obrigatório', 'err');
    const body = { title: f.title.trim(), description: f.description, bot: f.bot, public: Boolean(f.public), html: htmlVal };
    const r = editing
      ? await run('save', () => pagesApi.patch(initial.id!, body), 'Página salva')
      : await run('save', () => pagesApi.add(body), 'Página criada');
    if (r) { onClose(); onSaved(r); }
  };

  return (
    <Sheet visible full title={editing ? 'Editar ' + initial.title : 'Nova página HTML'} onClose={onClose}
      right={<SmallBtn variant="primary" label="Salvar" busy={busy === 'save'} disabled={editing && full.loading} onPress={submit} />}>
      <ErrorLine error={full.error} onRetry={() => full.reload()} />
      <Label>Título</Label>
      <TextInput style={ops.input} value={f.title} onChangeText={(title) => setF((c) => ({ ...c, title }))} placeholder="Painel de custos semanais"
        placeholderTextColor={t.muted} maxLength={120} autoFocus={!editing} />
      <Label>Bot</Label>
      <BotPicker bots={bots} value={f.bot} onChange={(bot) => setF((c) => ({ ...c, bot }))} label="Bot" />
      <Label>Descrição</Label>
      <TextInput style={ops.input} value={f.description} onChangeText={(description) => setF((c) => ({ ...c, description }))}
        placeholder="Atualizado todo dia pela rotina das 8h" placeholderTextColor={t.muted} maxLength={300} />
      <View style={[kitStyles.row, { marginTop: 4 }]}>
        <Switch value={f.public} onValueChange={(v) => setF((c) => ({ ...c, public: v }))} trackColor={{ false: t.sunken, true: t.ok }} />
        <Text style={{ color: t.text, flex: 1, fontSize: 13.5, lineHeight: 19 }}><Text style={{ fontWeight: '700' }}>Link público</Text> — Gera uma URL com token que pode ser aberta sem login</Text>
      </View>
      <Label>Código HTML</Label>
      {editing && full.loading && f.html === null ? <Skeleton rows={1} height={260} /> : (
        <TextInput style={codeInput} multiline value={htmlVal} onChangeText={(html) => setF((c) => ({ ...c, html }))}
          autoCapitalize="none" autoCorrect={false} spellCheck={false} scrollEnabled={false} />
      )}
      <View style={[kitStyles.row, { justifyContent: 'flex-end', marginTop: 4 }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" icon="save-outline" sf="square.and.arrow.down" label="Salvar" busy={busy === 'save'} disabled={editing && full.loading} onPress={submit} />
      </View>
    </Sheet>
  );
}

export function PageHistorySheet({ page, onClose, onRestored }: { page: PageItem; onClose: () => void; onRestored: () => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const full = useLoad(() => pagesApi.get(page.id), [page.id]);
  const [busy, run] = useAction(toast);
  const list = (full.data?.history || page.history || []).slice().reverse();
  return (
    <Sheet visible full title={'Versões de ' + page.title} onClose={onClose}>
      <ErrorLine error={full.error} onRetry={() => full.reload()} />
      {full.loading && !list.length ? <Skeleton rows={3} height={90} /> : null}
      {!full.loading && !list.length ? <Text style={ops.muted}>Nenhuma versão anterior.</Text> : null}
      {list.map((h) => (
        <Card key={h.at}>
          <View style={kitStyles.wrap}>
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5 }}>{dateTime(h.at)}</Text>
            {h.title ? <Badge>{h.title}</Badge> : null}
            <View style={{ flex: 1 }} />
            <SmallBtn icon="arrow-undo-outline" sf="arrow.uturn.backward" label="Restaurar" busy={busy === h.at} onPress={async () => {
              const r = await run(h.at, () => pagesApi.restore(page.id, h.at), 'Versão restaurada');
              if (r) { onRestored(); onClose(); }
            }} />
          </View>
          <Text style={[ops.pre, { maxHeight: 160 }]} numberOfLines={10}>{(h.html || '').slice(0, 600)}</Text>
        </Card>
      ))}
    </Sheet>
  );
}

const LARGE_JSON_LIMIT = 60000;

export function PageDataSheet({ page, onClose, onSaved }: { page: PageItem; onClose: () => void; onSaved?: () => void }) {
  const ops = useOpsStyles();
  const toast = useToast();
  const ld = useLoad(() => pagesApi.data(page.id), [page.id]);
  const [editedRaw, setEditedRaw] = useState<string | null>(null);
  const [allowLarge, setAllowLarge] = useState(false);
  const [busy, run] = useAction(toast);
  const codeInput = [ops.input, { fontFamily: mono, fontSize: 12.5, minHeight: 240, textAlignVertical: 'top' as const }];
  const loadedRaw =
    ld.data !== undefined && ld.data !== null
      ? JSON.stringify(ld.data, null, 2)
      : '';
  const isTooLarge = editedRaw === null && !allowLarge && loadedRaw.length > LARGE_JSON_LIMIT;
  const raw = editedRaw !== null ? editedRaw : loadedRaw;
  const save = async () => {
    if (isTooLarge) return;
    let parsed: any;
    try { parsed = JSON.parse(raw || '{}'); } catch { return toast('JSON inválido', 'err'); }
    const r = await run('save', () => pagesApi.setData(page.id, parsed), 'Dados do Mini-App salvos');
    if (r) { onSaved?.(); onClose(); }
  };
  return (
    <Sheet visible full title={'Dados persistentes — ' + page.title} onClose={onClose}
      right={<SmallBtn variant="primary" label="Salvar" busy={busy === 'save'} disabled={ld.loading || isTooLarge} onPress={save} />}>
      <Text style={ops.muted}>
        Estado JSON salvo no SQLite e acessível via <Text style={{ fontFamily: mono }}>window.PageData</Text> dentro da página (e em <Text style={{ fontFamily: mono }}>/p/{page.id}/TOKEN/data</Text> se pública).
      </Text>
      <ErrorLine error={ld.error} onRetry={() => ld.reload()} />
      {ld.loading ? <Skeleton rows={1} height={240} /> : isTooLarge ? (
        <View style={{ gap: 10 }}>
          <Text style={ops.muted}>
            Este JSON é grande ({Math.round(loadedRaw.length / 1024)} KB, possivelmente com áudio ou mídia embutida). Editar diretamente no celular pode deixar o teclado lento.
          </Text>
          <Text style={[ops.pre, { maxHeight: 220 }]} numberOfLines={14}>{loadedRaw.slice(0, 1500)}…</Text>
          <SmallBtn icon="create-outline" sf="square.and.pencil" label="Carregar JSON completo para editar" onPress={() => setAllowLarge(true)} />
        </View>
      ) : (
        <TextInput style={codeInput} multiline value={raw} onChangeText={setEditedRaw} autoCapitalize="none" autoCorrect={false} spellCheck={false} scrollEnabled={false} />
      )}
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" icon="save-outline" sf="square.and.arrow.down" label="Salvar JSON" busy={busy === 'save'} disabled={ld.loading || isTooLarge} onPress={save} />
      </View>
    </Sheet>
  );
}
