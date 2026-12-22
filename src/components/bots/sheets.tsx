// Folhas de Bots: formulário, memória, histórico, templates e importação.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File as FsFile } from 'expo-file-system';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Card, SegmentedControl } from '@/components/ui';
import { botsApi } from '@/lib/bots/api';
import { dateTime, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, ErrorLine, Label, Sheet, SmallBtn, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { ProvIcon } from '@/components/ProvIcon';

export const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a', '#8e8e93'];
export const EMOJIS = ['🤖', '🔎', '📊', '✍️', '💼', '🧑‍💻', '📅', '💰', '🏠', '❤️', '🎯', '✨'];
const AUTO_OPTS: [string, string][] = [['', 'Herdar'], ['on', 'Ligado'], ['off', 'Desligado']];
const APPROVAL: [string, string][] = [['auto', 'Auto (ações sensíveis)'], ['when_asked', 'Só quando eu pedir'], ['ask', 'Sempre perguntar'], ['handoff', 'Passar para mim (Handoff)'], ['never', 'Nunca perguntar']];
export const APPROVAL_LABEL: Record<string, string> = { auto: 'Aprovação: Auto', when_asked: 'Só quando pedido', ask: 'Sempre pergunta', handoff: 'Handoff (usuário)', never: 'Sem aprovação' };

function Check({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={kitStyles.row}>
      <Switch value={on} onValueChange={onChange} />
      <Text style={{ color: t.text, flex: 1, fontSize: 13.5, lineHeight: 19 }}>{children}</Text>
    </View>
  );
}
const Choice = ({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) => (
  <View style={kitStyles.wrap}>{options.map(([v, l]) => <Chip key={v || 'x'} label={l} on={value === v} onPress={() => onChange(v)} />)}</View>
);

export function BotFormSheet({ initial, defaultBot, providers, mcpNames, onClose, onSaved }: { initial: any; defaultBot: any; providers: any; mcpNames: string[]; onClose: () => void; onSaved: (b: any) => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const editing = Boolean(initial?.id);
  const [f, setF] = useState<any>(() => ({ name: '', emoji: '✨', avatar: '', color: COLORS[0], description: '', instructions: '', provider: '', model: '', effort: '', agyModel: '', agyEffort: '', dsModel: '', memory: 'own', approvalMode: 'auto', allowRules: '', blockRules: '', policyEnforce: false, sandboxed: false, mcp: null, ...initial, autoTier: initial?.autoTier || '', autoProvider: initial?.autoProvider || '' }));
  const [hint, setHint] = useState('');
  const [autoGen, setAutoGen] = useState(!editing && !initial?.avatar);
  const [genBusy, setGenBusy] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [busy, run] = useAction(toast);
  const set = (k: string) => (v: any) => setF((c: any) => ({ ...c, [k]: v }));

  const provs: any[] = Array.isArray(providers?.providers) ? providers.providers : [];
  const effProvider = f.provider || (!initial?.isDefault && defaultBot?.provider) || providers?.defaultProvider || 'claude';
  const agy = effProvider === 'antigravity';
  const ds = effProvider === 'deepseek';
  const prov = provs.find((p) => p.id === effProvider) || provs[0];
  const provModels: any[] = Array.isArray(prov?.models) ? prov.models : [];
  const agyModel = agy && provModels.find((m: any) => m.id === f.agyModel);
  const dsModelVal = f.dsModel || f.model;
  const efforts: string[] = agy
    ? (Array.isArray(agyModel?.efforts) ? agyModel.efforts : [])
    : (Array.isArray(prov?.efforts) ? prov.efforts : []);
  const limited = Array.isArray(f.mcp);
  const toggleMcp = (n: string) => setF((c: any) => ({ ...c, mcp: c.mcp.includes(n) ? c.mcp.filter((x: string) => x !== n) : [...c.mcp, n] }));

  const pickAvatar = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (r.canceled || !r.assets?.[0]) return;
    try {
      const ctx = ImageManipulator.manipulate(r.assets[0].uri);
      ctx.resize({ width: 256, height: 256 });
      const img = await ctx.renderAsync();
      const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
      set('avatar')('data:image/jpeg;base64,' + out.base64);
      setAutoGen(false);
    } catch (e: any) { toast(e?.message || 'Falha ao processar a imagem', 'err'); }
  };
  const generate = async () => {
    if (genBusy) return;
    setGenBusy(true);
    try {
      const payload = { name: f.name.trim() || 'Bot', description: f.description, instructions: f.instructions, color: f.color, emoji: f.emoji, hint: hint.trim() };
      const r = editing ? await botsApi.genAvatarFor(f.id, { ...payload, save: false }) : await botsApi.genAvatar(payload);
      if (r?.avatar) { set('avatar')(r.avatar); setAutoGen(false); toast('Avatar 3D gerado!'); }
    } catch (e: any) { toast(e?.message || 'Falha ao gerar avatar com IA', 'err'); } finally { setGenBusy(false); }
  };
  const submit = async () => {
    const body = { name: f.name.trim(), emoji: f.emoji, avatar: f.avatar || '', color: f.color, description: f.description, instructions: f.instructions,
      provider: f.provider, model: agy ? '' : (ds ? dsModelVal : f.model), effort: agy ? '' : f.effort, agyModel: agy ? f.agyModel : '', agyEffort: agy ? f.agyEffort : '', dsModel: ds ? dsModelVal : '', memory: f.memory,
      approvalMode: f.approvalMode || 'auto', allowRules: f.allowRules || '', blockRules: f.blockRules || '', policyEnforce: Boolean(f.policyEnforce), sandboxed: Boolean(f.sandboxed), mcp: f.mcp, autoTier: f.autoTier || '', autoProvider: f.autoProvider || '' };
    const r = editing ? await run('save', () => botsApi.patch(f.id, body), 'Bot salvo') : await run('save', () => botsApi.add(body), 'Bot criado');
    if (r) {
      if (!editing && !f.avatar && autoGen && (r as any).id) {
        botsApi.genAvatarFor((r as any).id, { async: true, hint: hint.trim() }).then(() => toast('Gerando avatar 3D em segundo plano…')).catch(() => {});
      }
      onSaved(r); onClose();
    }
  };

  return (
    <Sheet visible full title={editing ? `Editar ${initial.name}` : 'Novo bot'} onClose={onClose}>
      <Label>Nome</Label>
      <TextInput style={ops.input} value={f.name} onChangeText={set('name')} maxLength={40} placeholder="Pesquisador" placeholderTextColor={t.muted} autoFocus={!editing} />

      <Label>Ícone</Label>
      <View style={kitStyles.row}>
        <View><BotAvatar bot={f} size={48} />{genBusy ? <View style={s.genSpin}><Text style={{ color: '#ffffff', fontSize: 10 }}>…</Text></View> : null}</View>
        <View style={[kitStyles.wrap, { flex: 1 }]}>
          <SmallBtn icon="image-outline" sf="photo" label="Imagem" onPress={pickAvatar} />
          <SmallBtn icon="color-wand-outline" sf="wand.and.stars" label={genBusy ? 'Gerando…' : f.avatar ? 'Gerar novamente' : 'Gerar com IA'} disabled={genBusy} onPress={generate} />
          {f.avatar ? <SmallBtn variant="ghost" label="Remover imagem" onPress={() => set('avatar')('')} /> : null}
        </View>
      </View>
      <TextInput style={ops.input} value={hint} onChangeText={setHint} maxLength={140} placeholder="Acessório/detalhe opcional para o fantasminha 3D (ex.: envelope, ferramentas, telescópio)…" placeholderTextColor={t.muted} />
      {!editing && !f.avatar ? <Check on={autoGen} onChange={setAutoGen}>Gerar avatar 3D com IA automaticamente em segundo plano ao criar</Check> : null}
      <View style={kitStyles.wrap}>
        <TextInput style={[ops.input, { width: 64, textAlign: 'center' }]} value={f.emoji} onChangeText={set('emoji')} maxLength={8} accessibilityLabel="Emoji" />
        {EMOJIS.map((x) => <Chip key={x} label={x} on={f.emoji === x} onPress={() => setF({ ...f, emoji: x, avatar: '' })} />)}
      </View>

      <Label>Cor</Label>
      <View style={kitStyles.wrap}>
        {COLORS.map((c) => (
          <Pressable
            key={c}
            accessibilityLabel={c}
            onPress={() => { haptic.selection(); set('color')(c); }}
            style={[s.dot, { backgroundColor: c }, f.color === c && { borderColor: t.text, borderWidth: 2.5 }]}
          />
        ))}
      </View>

      <Label>Descrição</Label>
      <TextInput style={ops.input} value={f.description} onChangeText={set('description')} maxLength={300} placeholder="Pesquisa na web e resume com fontes" placeholderTextColor={t.muted} />
      <Text style={ops.muted}>Uma linha. Os outros bots leem isto para saber o que este faz.</Text>

      <Label>Instruções</Label>
      <TextInput style={[ops.input, { minHeight: 150, textAlignVertical: 'top' }]} multiline value={f.instructions} onChangeText={set('instructions')} placeholder="Você é meu pesquisador. Sempre cite as fontes com link, responda em tópicos curtos e termine com uma recomendação." placeholderTextColor={t.muted} />
      <Text style={ops.muted}>Como este bot deve agir, falar e trabalhar. As versões anteriores ficam no histórico.</Text>

      <Label>Provedor</Label>
      <View style={kitStyles.wrap}>
        <Chip label="herdar (padrão)" on={!f.provider} onPress={() => setF({ ...f, provider: '', model: '', effort: '', agyModel: '', agyEffort: '', dsModel: '' })} />
        {provs.map((p) => (
          <View key={p.id} style={p.installed ? undefined : { opacity: 0.42 }} pointerEvents={p.installed ? 'auto' : 'none'}>
            <Chip
              leading={<ProvIcon id={p.id} size={13} />}
              label={p.name + (p.installed ? '' : ' (não instalado)')}
              on={f.provider === p.id}
              onPress={p.installed ? () => setF({ ...f, provider: p.id, model: '', effort: '', agyModel: '', agyEffort: '', dsModel: '' }) : undefined}
            />
          </View>
        ))}
      </View>
      <Label>Modelo</Label>
      <View style={kitStyles.wrap}>
        {(() => {
          const cur = agy ? f.agyModel : (ds ? dsModelVal : f.model);
          const pick = (v: string) => setF(agy ? { ...f, agyModel: v, agyEffort: '' } : ds ? { ...f, dsModel: v, model: v } : { ...f, model: v });
          return [<Chip key="" label="herdar (padrão)" on={!cur} onPress={() => pick('')} />, ...provModels.map((m: any) => <Chip key={m.id} label={m.label} on={cur === m.id} onPress={() => pick(m.id)} />)];
        })()}
      </View>
      {efforts.length > 0 ? (
        <>
          <Label>Esforço</Label>
          <Choice options={[['', 'herdar (padrão)'], ...efforts.map((x) => [x, x] as [string, string])]} value={(agy ? f.agyEffort : f.effort) || ''} onChange={(v) => setF(agy ? { ...f, agyEffort: v } : { ...f, effort: v })} />
        </>
      ) : null}

      <Label>Memória</Label>
      <Choice options={[['own', 'Própria + geral'], ['shared', 'Só a geral']]} value={f.memory} onChange={set('memory')} />
      <Text style={ops.muted}>A memória geral do usuário vale para todos os bots.</Text>

      <Label>Política de aprovação</Label>
      <Choice options={APPROVAL} value={f.approvalMode || 'auto'} onChange={set('approvalMode')} />
      <Text style={ops.muted}>Define quando o bot deve pedir aprovação via cartão antes de agir.</Text>

      <Card>
        <View style={kitStyles.row}>
          <NativeIcon sf="wand.and.stars" fallback="color-wand-outline" size={16} color={t.accent} weight="semibold" />
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>Roteamento Automático (/auto)</Text>
        </View>
        <Text style={ops.muted}>Herdar segue as Configurações. Ligado/Desligado vale só para este bot; a trava da conversa tem prioridade.</Text>
        {([['autoTier', 'Modelo automático'], ['autoProvider', 'Provedor automático']] as const).map(([k, label]) => (
          <View key={k} style={{ gap: 4 }}>
            <Text style={{ color: t.text, fontSize: 13.5, fontWeight: '500' }}>{label}</Text>
            <Choice options={AUTO_OPTS} value={f[k] || ''} onChange={set(k)} />
          </View>
        ))}
      </Card>

      <Card>
        <Pressable
          onPress={() => { haptic.selection(); setRulesOpen(!rulesOpen); }}
          style={kitStyles.row}
        >
          <NativeIcon sf="checkmark.shield" fallback="shield-checkmark-outline" size={16} color={t.accent} weight="semibold" />
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 15, flex: 1 }}>Regras de permissão (Permitir / Bloquear)</Text>
          <NativeIcon sf={rulesOpen ? 'chevron.up' : 'chevron.down'} fallback={rulesOpen ? 'chevron-up' : 'chevron-down'} size={15} color={t.muted} weight="semibold" />
        </Pressable>
        {rulesOpen ? (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Check on={Boolean(f.policyEnforce)} onChange={set('policyEnforce')}><Text style={{ fontWeight: '700' }}>Aplicar regras no servidor (PreToolUse)</Text> · Valida ferramentas fora do prompt do modelo</Check>
            <Check on={Boolean(f.sandboxed)} onChange={set('sandboxed')}><Text style={{ fontWeight: '700' }}>Sandbox isolado (chaves fora do ambiente)</Text> · Remove tokens sensíveis do env e bloqueia leitura direta de arquivos do Cofre</Check>
            <Label>Sempre permitir sem perguntar</Label>
            <TextInput style={[ops.input, { minHeight: 70, textAlignVertical: 'top' }]} multiline value={f.allowRules || ''} onChangeText={set('allowRules')} placeholder="Ex.: Consultar clima, ler Gmail, gerar dashboards" placeholderTextColor={t.muted} />
            <Label>Sempre bloquear / exigir aprovação</Label>
            <TextInput style={[ops.input, { minHeight: 70, textAlignVertical: 'top' }]} multiline value={f.blockRules || ''} onChangeText={set('blockRules')} placeholder="Ex.: Nunca apagar e-mails, nunca enviar mensagens sem aprovação" placeholderTextColor={t.muted} />
          </View>
        ) : null}
      </Card>

      <Label>Ferramentas MCP</Label>
      <Choice options={[['all', 'Todos'], ['some', 'Só os escolhidos']]} value={limited ? 'some' : 'all'} onChange={(v) => setF({ ...f, mcp: v === 'all' ? null : (limited ? f.mcp : []) })} />
      <Text style={ops.muted}>{agy ? 'No Antigravity, o limite de MCP não se aplica.' : 'Limite quais servidores MCP do Claude Code este bot pode usar.'}</Text>
      {limited ? (
        <View style={kitStyles.wrap}>
          {!mcpNames.length ? <Text style={ops.muted}>Nenhum servidor MCP do Claude Code instalado.</Text> : null}
          {mcpNames.map((n) => <Chip key={n} label={n} on={f.mcp.includes(n)} onPress={() => toggleMcp(n)} />)}
        </View>
      ) : null}

      <View style={[kitStyles.row, { justifyContent: 'flex-end', marginTop: 6 }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Salvar" busy={busy === 'save'} disabled={!f.name.trim()} onPress={submit} />
      </View>
    </Sheet>
  );
}

export function MemorySheet({ bot, onClose }: { bot: any; onClose: () => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const mem = useLoad(() => botsApi.memory(bot.id), [bot.id]);
  const [text, setText] = useState<string | null>(null);
  const [busy, run] = useAction(toast);
  const value = text ?? mem.data?.content ?? '';
  const save = async () => { if (await run('save', () => botsApi.saveMemory(bot.id, value), 'Memória salva')) onClose(); };
  const bytes = new TextEncoder().encode(value).length;
  return (
    <Sheet visible full title={`Memória de ${bot.name}`} onClose={onClose}>
      <ErrorLine error={mem.error} onRetry={() => mem.reload()} />
      <Text style={ops.muted}>Notas que só este bot usa, uma por linha. O próprio bot também atualiza este arquivo:{mem.data?.file ? ' ' + mem.data.file : ''}</Text>
      <TextInput style={[ops.input, { minHeight: 260, textAlignVertical: 'top', fontFamily: mono, fontSize: 13 }]} multiline value={value} onChangeText={setText} placeholder="- O usuário prefere relatórios curtos" placeholderTextColor={t.muted} />
      <Text style={ops.muted}>{bytes} bytes (ideal até ~4 KB)</Text>
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Salvar" busy={busy === 'save'} disabled={mem.loading} onPress={save} />
      </View>
    </Sheet>
  );
}

const VIA: Record<string, string> = { panel: 'painel', agent: 'pelo próprio bot', restore: 'restauração' };
export function HistorySheet({ bot, onClose, onRestored }: { bot: any; onClose: () => void; onRestored: () => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const list: any[] = (Array.isArray(bot?.history) ? bot.history : []).slice().reverse();
  return (
    <Sheet visible full title={`Histórico de ${bot.name}`} onClose={onClose}>
      {!list.length ? <Text style={ops.muted}>Sem versões anteriores.</Text> : null}
      {list.map((h) => (
        <Card key={h.at}>
          <View style={kitStyles.row}>
            <Text style={{ color: t.text, fontWeight: '700', flex: 1 }}>{dateTime(h.at)}</Text>
            <Badge>{VIA[h.via || 'panel'] || h.via}</Badge>
          </View>
          <Text style={ops.pre} numberOfLines={8}>{h.instructions || '(vazio)'}</Text>
          <SmallBtn icon="refresh" label="Restaurar" busy={busy === h.at} onPress={async () => { const r = await run(h.at, () => botsApi.restore(bot.id, h.at), 'Instruções restauradas'); if (r) { onRestored(); onClose(); } }} />
        </Card>
      ))}
    </Sheet>
  );
}

export function TemplatesSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (b: any) => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const tpls = useLoad(() => botsApi.templates(), []);
  const [busy, run] = useAction(toast);
  const use = async (tpl: any) => { const r = await run(tpl.id, () => botsApi.fromTemplate(tpl.id), 'Bot criado a partir do template!'); if (r) { onCreated(r); onClose(); } };
  return (
    <Sheet visible full title="Templates de Bots" onClose={onClose}>
      <ErrorLine error={tpls.error} onRetry={() => tpls.reload()} />
      <Text style={ops.muted}>Comece com bots prontos inspirados no Grok Bot. Cada template cria o bot, sua skill e rotina (pausada até você ativar).</Text>
      {(Array.isArray(tpls.data) ? tpls.data : []).map((tpl) => (
        <Card key={tpl.id}>
          <View style={kitStyles.row}>
            <BotAvatar bot={tpl} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontWeight: '700', fontSize: 15.5 }}>{tpl.name}</Text>
              <Text style={ops.muted} numberOfLines={2}>{tpl.description}</Text>
            </View>
          </View>
          {tpl.example ? <Text style={ops.pre} numberOfLines={4}>{tpl.example}</Text> : null}
          <View style={kitStyles.wrap}>
            {tpl.skill ? <Badge>+ 1 skill</Badge> : null}
            {tpl.routine ? <Badge>+ 1 rotina pausada</Badge> : null}
            {tpl.approvalMode ? <Badge>{APPROVAL_LABEL[tpl.approvalMode] || tpl.approvalMode}</Badge> : null}
          </View>
          <SmallBtn block variant="primary" icon="add" label="Criar bot" busy={busy === tpl.id} onPress={() => use(tpl)} />
        </Card>
      ))}
    </Sheet>
  );
}

const GROK_EXPORT_PROMPT = `Export your complete configuration as a single JSON object (format "grok-bot-export") without any passwords, API keys, or private personal data. Include:
{
  "format": "grok-bot-export",
  "name": "...",
  "description": "...",
  "instructions": "...",
  "rules": ["..."],
  "skills": [{ "name": "...", "description": "...", "steps": "..." }],
  "routines": [{ "name": "...", "cron": "...", "trigger": "...", "prompt": "..." }]
}
Reply with only the JSON block.`;

export function ImportSheet({ onClose, onImported }: { onClose: () => void; onImported: (b: any) => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const [tab, setTab] = useState<'grok' | 'json'>('grok');
  const [text, setText] = useState('');
  const [busy, run] = useAction(toast);
  const pickFile = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain'], copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    try { setText(await new FsFile(r.assets[0].uri).text()); } catch (e: any) { toast(e?.message || 'Não foi possível ler o arquivo', 'err'); }
  };
  const submit = async () => { const r = await run('imp', () => botsApi.importBot(text), 'Bot importado com sucesso!'); if (r) { onImported(r); onClose(); } };
  return (
    <Sheet visible full title="Importar bot" onClose={onClose}>
      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { value: 'grok', label: 'Do Grok Bot' },
          { value: 'json', label: 'Receita JSON' },
        ]}
      />
      {tab === 'grok' ? (
        <Card>
          <View style={kitStyles.row}>
            <Text style={{ color: t.text, fontWeight: '600', flex: 1, fontSize: 13.5 }}>1. Copie este prompt e envie para seu bot no Grok Bot:</Text>
            <SmallBtn icon="copy-outline" sf="doc.on.doc" label="Copiar prompt" onPress={async () => { await Clipboard.setStringAsync(GROK_EXPORT_PROMPT); toast('Copiado'); }} />
          </View>
          <Text style={ops.pre} numberOfLines={9}>{GROK_EXPORT_PROMPT}</Text>
        </Card>
      ) : null}
      <View style={kitStyles.row}>
        <SmallBtn icon="cloud-upload-outline" sf="icloud.and.arrow.up" label="Escolher arquivo .json" onPress={pickFile} />
        <Text style={[ops.muted, { flex: 1 }]}>Cole a resposta JSON abaixo ou envie o arquivo exportado.</Text>
      </View>
      <Label>JSON</Label>
      <TextInput style={[ops.input, { minHeight: 180, textAlignVertical: 'top', fontFamily: mono, fontSize: 12.5 }]} multiline autoCapitalize="none" autoCorrect={false} value={text} onChangeText={setText} placeholder='{"format":"grok-bot-export","name":"..."}' placeholderTextColor={t.muted} />
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Importar bot" busy={busy === 'imp'} disabled={!text.trim()} onPress={submit} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' },
  genSpin: { position: 'absolute', inset: 0, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
});
