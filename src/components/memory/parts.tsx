// Peças da tela Memória: campos, busca, visualizador, editor e "Sugerir mudança".
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { SegmentedControl } from '@/components/ui';
import { Md } from '@/components/chat/Md';
import { Chip, Label, Sheet, SmallBtn, confirmAsk, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import { AREA_OPTIONS, LOCAL_TYPES, SuggestItem, suggestChange } from '@/lib/memory/api';
import { useNavigateScreen } from '@/lib/ops/nav';

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const ops = useOpsStyles();
  return (
    <View style={{ gap: 4 }}>
      <Label>{label}</Label>
      {children}
      {hint ? <Text style={ops.muted}>{hint}</Text> : null}
    </View>
  );
}

export function SearchBox({ value, onChange, placeholder = 'Buscar' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const t = useTheme();
  return (
    <GlassSurface style={staticStyles.search}>
      <NativeIcon sf="magnifyingglass" fallback="search" size={16} color={t.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        selectionColor={t.accent}
        style={[staticStyles.searchInput, { color: t.text }]}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {value ? (
        <Pressable
          hitSlop={8}
          onPress={() => {
            haptic.light();
            onChange('');
          }}
          accessibilityLabel="Limpar"
        >
          <NativeIcon sf="xmark.circle.fill" fallback="close-circle" size={16} color={t.muted} />
        </Pressable>
      ) : null}
    </GlassSurface>
  );
}

export function Input(props: React.ComponentProps<typeof TextInput> & { code?: boolean }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const { code, style, ...rest } = props;
  return (
    <TextInput
      placeholderTextColor={t.muted}
      selectionColor={t.accent}
      {...rest}
      style={[
        ops.input,
        rest.multiline && { minHeight: 120, textAlignVertical: 'top' },
        code && { fontFamily: mono, fontSize: 13 },
        style,
      ]}
    />
  );
}

// ---------- visualizador ----------
export function Viewer({ visible, title, meta, body, onEdit, onDelete, onSuggest, onClose }: {
  visible: boolean; title: string; meta?: React.ReactNode; body?: string | null; onEdit?: () => void; onDelete?: () => void; onSuggest?: () => void; onClose: () => void;
}) {
  const t = useTheme();
  return (
    <Sheet visible={visible} full title={title} onClose={onClose}>
      {meta ? <View style={{ gap: 4 }}>{meta}</View> : null}
      <View style={kitStyles.wrap}>
        <SmallBtn variant="primary" icon="chatbubble-ellipses-outline" label="Sugerir mudança" onPress={() => onSuggest?.()} disabled={!onSuggest} />
        {onEdit ? <SmallBtn icon="create-outline" label="Editar" onPress={onEdit} /> : null}
        {onDelete ? <SmallBtn variant="danger" icon="trash-outline" label="Apagar" onPress={onDelete} /> : null}
      </View>
      {body == null ? <ActivityIndicator color={t.accent} style={{ marginTop: 12 }} /> : <Md text={body} />}
    </Sheet>
  );
}

export function Code({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Text style={{ fontFamily: mono, color: t.text, fontSize: 12.5 }} selectable>
      {children}
    </Text>
  );
}

// ---------- editor ----------
export function Editor({ initial, local, onSave, onClose }: { initial: any; local?: boolean; onSave: (v: any) => Promise<void>; onClose: () => void }) {
  const t = useTheme();
  const [v, setV] = useState<any>(initial);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: string) => (val: string) => setV((cur: any) => ({ ...cur, [k]: val }));
  const isNew = !initial.exists;
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const beforeClose = async () => !dirty || (await confirmAsk('Descartar alterações não salvas?', '', 'Descartar'));
  const previewText = local ? (isNew ? v.body : v.raw) : v.body;

  const validate = () => {
    if (local) {
      if (!isNew) return '';
      if (!/^[\w\-.]+$/.test(String(v.name || ''))) return 'Nome do arquivo inválido (kebab-case, sem .md).';
      if (!String(v.description || '').trim()) return 'Preencha a descrição.';
      return '';
    }
    if (isNew && !/^[\w\-./]+\.md$/.test(String(v.path || ''))) return 'Caminho inválido (ex.: notes/assunto.md).';
    if (!String(v.title || '').trim()) return 'Preencha o título.';
    return '';
  };
  const submit = async () => {
    const e = validate();
    setErr(e);
    if (e) return;
    setBusy(true);
    try { await onSave(v); onClose(); } catch { setBusy(false); }
  };

  return (
    <Sheet
      visible
      full
      title={isNew ? 'Nova' : 'Editar'}
      onClose={onClose}
      beforeClose={beforeClose}
      right={<SmallBtn variant="primary" label="Salvar" busy={busy} onPress={submit} />}
    >
      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { value: 'edit', label: 'Editar' },
          { value: 'preview', label: 'Visualizar' },
        ]}
      />
      {err ? <Text style={{ color: t.danger, fontSize: 13 }}>{err}</Text> : null}
      {tab === 'preview' ? (
        <View style={[staticStyles.preview, { backgroundColor: t.card, borderRadius: t.radius, borderColor: t.border }]}>
          <Md text={previewText || ''} />
        </View>
      ) : local ? (
        isNew ? (
          <>
            <Field label="Nome do arquivo" hint="kebab-case, sem .md"><Input value={v.name} onChangeText={set('name')} autoCapitalize="none" autoCorrect={false} /></Field>
            <Field label="Título"><Input value={v.title} onChangeText={set('title')} /></Field>
            <Field label="Descrição (uma linha)"><Input value={v.description} onChangeText={set('description')} /></Field>
            <Field label="Tipo">
              <View style={kitStyles.wrap}>{LOCAL_TYPES.map((x) => <Chip key={x} label={x} on={v.type === x} onPress={() => set('type')(x)} />)}</View>
            </Field>
            <Field label="Área (Nod)">
              <View style={kitStyles.wrap}>{AREA_OPTIONS.map(([k, l]) => <Chip key={k || 'none'} label={l} on={(v.area || '') === k} onPress={() => set('area')(k)} />)}</View>
            </Field>
            <Field label="Conteúdo (Markdown)"><Input multiline value={v.body} onChangeText={set('body')} style={{ minHeight: 200 }} /></Field>
          </>
        ) : (
          <Field label={'Arquivo ' + v.file}><Input multiline code value={v.raw} onChangeText={set('raw')} style={{ minHeight: 360 }} autoCapitalize="none" autoCorrect={false} /></Field>
        )
      ) : (
        <>
          {isNew ? <Field label="Caminho" hint="ex.: notes/assunto.md"><Input value={v.path} onChangeText={set('path')} autoCapitalize="none" autoCorrect={false} /></Field> : null}
          <Field label="Título"><Input value={v.title} onChangeText={set('title')} /></Field>
          <Field label="Tipo (kind)"><Input value={v.kind} onChangeText={set('kind')} placeholder="fact" autoCapitalize="none" /></Field>
          <Field label="Tags"><Input value={v.tags} onChangeText={set('tags')} placeholder="tag1, tag2" autoCapitalize="none" /></Field>
          <Field label="Conteúdo (Markdown)"><Input multiline code value={v.body} onChangeText={set('body')} style={{ minHeight: 280 }} /></Field>
        </>
      )}
      <SmallBtn block variant="primary" label="Salvar" busy={busy} onPress={submit} />
    </Sheet>
  );
}

// ---------- sugerir mudança ----------
export function SuggestSheet({ item, onClose }: { item: SuggestItem; onClose: () => void }) {
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const ops = useOpsStyles();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const id = await suggestChange(item, text);
      onClose();
      navigateScreen('chat', { chat: id });
    } catch (e: any) { toast(e?.message || 'Erro', 'err'); setBusy(false); }
  };
  return (
    <Sheet visible title="Sugerir mudança" onClose={onClose}>
      <Text style={ops.muted}>Abre uma conversa nova com a IA, já com &quot;{item.label}&quot; como contexto.</Text>
      <Input multiline autoFocus value={text} onChangeText={setText} placeholder="Ex.: isso está desatualizado, o número mudou para…" />
      <SmallBtn block variant="primary" icon="chatbubble-ellipses-outline" label="Abrir conversa" busy={busy} disabled={!text.trim()} onPress={send} />
    </Sheet>
  );
}

export function useMemoryPartStyles() {
  const t = useTheme();
  return useMemo(
    () =>
      StyleSheet.create({
        row: {
          padding: 14,
          borderRadius: t.radius,
          backgroundColor: t.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: t.border,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        },
        title: {
          color: t.text,
          fontSize: 15.5,
          fontWeight: '600',
          flexShrink: 1,
          letterSpacing: -0.15,
        },
      }),
    [t],
  );
}

const staticStyles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  preview: {
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
