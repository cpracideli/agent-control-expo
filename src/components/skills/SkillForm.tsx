// Formulário de skill (criar/editar) + importação do GitHub.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { Input } from '@/components/ui';
import { Label, Sheet, SmallBtn, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';
import BotPicker from '@/components/bots/BotPicker';
import { useAction } from '@/lib/ops/util';
import { skillsApi } from '@/lib/skills/api';

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const ops = useOpsStyles();
  return (
    <View style={{ gap: 4 }}>
      <Label>{label}</Label>
      {children}
      {hint ? <Text style={ops.muted}>{hint}</Text> : null}
    </View>
  );
}

export function SkillForm({ initial, bots, onClose, onSaved }: { initial: any; bots: any[]; onClose: () => void; onSaved: (r: any) => void }) {
  const t = useTheme();
  const toast = useToast();
  const editing = Boolean(initial?.slug);
  const [f, setF] = useState<any>({ name: '', slug: '', description: '', instructions: '', bot: '', ...initial });
  const [busy, run] = useAction(toast);
  const [err, setErr] = useState('');
  const set = (k: string) => (v: string) => setF((cur: any) => ({ ...cur, [k]: v }));

  const submit = async () => {
    if (!String(f.name || '').trim()) { setErr('Preencha o nome.'); return; }
    if (!String(f.instructions || '').trim()) { setErr('Preencha as instruções.'); return; }
    setErr('');
    const body = { name: f.name.trim(), slug: String(f.slug || '').trim() || undefined, description: f.description || '', instructions: f.instructions, bot: f.bot || '' };
    const r = editing
      ? await run('save', () => skillsApi.patch(initial.slug, body), 'Skill atualizada')
      : await run('save', () => skillsApi.add(body), 'Skill criada');
    if (r) { onSaved(r); onClose(); }
  };

  return (
    <Sheet
      visible
      full
      title={editing ? `Editar skill: ${initial.name}` : 'Criar skill'}
      onClose={onClose}
      right={<SmallBtn variant="primary" label="Salvar" busy={busy === 'save'} onPress={submit} />}
    >
      {err ? <Text style={{ color: t.danger, fontSize: 13 }}>{err}</Text> : null}
      <Field label="Nome">
        <Input autoFocus={!editing} value={f.name} onChangeText={set('name')} placeholder="Ex.: Resumo Executivo" maxLength={80} />
      </Field>
      <Field label="Bot" hint="Opcional: vincular a um bot específico ou deixar disponível para todos.">
        <BotPicker bots={bots || []} value={f.bot || ''} onChange={(bot) => setF((cur: any) => ({ ...cur, bot }))} label="Bot" emptyLabel="Todos os bots" />
      </Field>
      <Field label="Quando usar" hint="Ajuda os bots a escolherem a skill automaticamente.">
        <Input value={f.description} onChangeText={set('description')} placeholder="Ex.: Sempre que precisar resumir documentos ou reuniões" maxLength={300} />
      </Field>
      <Field label="Passo a passo / Instruções" hint="Instruções claras que o bot vai seguir quando a skill for ativada.">
        <Input
          style={{ minHeight: 240, textAlignVertical: 'top' }}
          multiline
          value={f.instructions}
          onChangeText={set('instructions')}
          placeholder={'1. Leia o conteúdo...\n2. Destaque os 3 pontos principais...'}
        />
      </Field>
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Salvar" busy={busy === 'save'} onPress={submit} />
      </View>
    </Sheet>
  );
}

export function GithubImportSheet({ onClose, onImported }: { onClose: () => void; onImported: (r: any) => void }) {
  const ops = useOpsStyles();
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [busy, run] = useAction(toast);
  const submit = async () => {
    if (!url.trim()) return;
    const r = await run('imp', () => skillsApi.importGithub(url.trim()), 'Skills importadas do GitHub!');
    if (r) { onImported(r); onClose(); }
  };
  return (
    <Sheet visible title="Importar skills do GitHub" onClose={onClose}>
      <Text style={ops.muted}>
        Cole a URL de um repositório, pasta ou arquivo SKILL.md no GitHub. Apenas instruções em Markdown são importadas (scripts não são executados).
      </Text>
      <Field label="URL do GitHub">
        <Input
          autoFocus
          value={url}
          onChangeText={setUrl}
          placeholder="https://github.com/dono/repo/tree/main/skills"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          onSubmitEditing={submit}
        />
      </Field>
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" icon="download-outline" sf="arrow.down.circle" label="Importar" busy={busy === 'imp'} disabled={!url.trim()} onPress={submit} />
      </View>
    </Sheet>
  );
}
