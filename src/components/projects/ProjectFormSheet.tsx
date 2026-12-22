// Criar/editar projeto: identidade, instruções, repo GitHub / pasta existente / pasta nova, padrões e variáveis (.env).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { theme } from '@/constants/theme';
import { projectsApi } from '@/lib/projects/api';
import { PROJECT_COLORS, PROJECT_EMOJIS, parseDotEnvText, projectBranch, projectRepoFullName, projectWorkdirDisplay, slugifyProject } from '@/lib/projects/projects';
import { Badge, Chip, ErrorLine, Label, Sheet, SmallBtn, haptic, kitStyles, useToast } from '@/components/ops/kit';
import { ProjectTile } from './parts';

type Saved = { key: string; hint?: string; replacing: boolean; newValue: string; show: boolean; deleted: boolean };
type NewEnv = { id: number; key: string; value: string; show: boolean };
const MODE_LABEL: Record<string, string> = { github: 'Repositório GitHub', existing: 'Pasta existente', local: 'Nova pasta local' };
const ph = theme.muted;

export default function ProjectFormSheet({ initial, initialSection, bots, providers, onClose, onSaved }: {
  initial: any; initialSection?: string; bots?: any[] | null; providers?: any; onClose: () => void; onSaved?: (r: any) => void;
}) {
  const toast = useToast();
  const editing = Boolean(initial?.id);

  const [f, setF] = useState(() => ({
    name: initial?.name || '', slug: initial?.id || '', description: initial?.description || '', emoji: initial?.emoji || '📁',
    color: initial?.color || PROJECT_COLORS[0], instructions: initial?.instructions || '', defaultBot: initial?.defaultBot || '',
    defaultProvider: initial?.defaultProvider || '', defaultModel: initial?.defaultModel || '', mode: initial?.mode || 'github',
    repo: initial?.repo?.fullName || '', repoUrl: '', branch: initial?.repo?.branch || 'main', workdir: initial?.workdirRel || '', initGit: true,
  }));
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.id));
  const [manualRepo, setManualRepo] = useState(false);
  const [repoQuery, setRepoQuery] = useState('');
  const [dirQuery, setDirQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [showDefaults, setShowDefaults] = useState(Boolean(initial?.defaultBot || initial?.defaultProvider || initial?.defaultModel));
  const [gh, setGh] = useState<any>({ loading: false, loaded: false, data: null, error: '' });
  const [dirs, setDirs] = useState<any>({ loading: false, loaded: false, data: null, error: '' });

  const loadGh = async (refresh = false) => {
    setGh((s: any) => ({ ...s, loading: true, error: '' }));
    try {
      const data = await projectsApi.githubRepos(refresh);
      setGh({ loading: false, loaded: true, data, error: '' });
      if (data && data.authenticated === false && !f.repo) setManualRepo(true);
    } catch (e: any) { setGh((s: any) => ({ ...s, loading: false, loaded: true, error: e.message })); }
  };
  const loadDirs = async () => {
    setDirs((s: any) => ({ ...s, loading: true, error: '' }));
    try { setDirs({ loading: false, loaded: true, data: await projectsApi.workspaceDirs(), error: '' }); }
    catch (e: any) { setDirs((s: any) => ({ ...s, loading: false, loaded: true, error: e.message })); }
  };
  useEffect(() => {
    if (editing) return;
    if (f.mode === 'github' && !gh.loaded && !gh.loading) loadGh(false);
    if (f.mode === 'existing' && !dirs.loaded && !dirs.loading) loadDirs();
  }, [editing, f.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Variáveis de ambiente
  const [savedEnvs, setSavedEnvs] = useState<Saved[]>([]);
  const [envLoading, setEnvLoading] = useState(editing);
  const [envLoadErr, setEnvLoadErr] = useState('');
  const [newEnvs, setNewEnvs] = useState<NewEnv[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const seq = useRef(0);

  useEffect(() => {
    if (!editing) return undefined;
    let cancel = false;
    setEnvLoading(true);
    projectsApi.envs(initial.id)
      .then((res) => { if (!cancel) { setSavedEnvs((res?.items || []).map((it: any) => ({ ...it, replacing: false, newValue: '', show: false, deleted: false }))); setEnvLoadErr(''); } })
      .catch((e) => { if (!cancel) setEnvLoadErr(e.message); })
      .finally(() => { if (!cancel) setEnvLoading(false); });
    return () => { cancel = true; };
  }, [editing, initial?.id]);

  const effectiveSlug = slugTouched ? slugifyProject(f.slug) : slugifyProject(f.name);
  const set = (k: string) => (v: string) => setF((c) => ({ ...c, [k]: v }));

  const ghRepos = useMemo(() => {
    const items: any[] = gh.data?.repos || [];
    const q = repoQuery.trim().toLowerCase();
    return !q ? items : items.filter((r) => [r.fullName, r.description, r.language].some((x) => String(x || '').toLowerCase().includes(q)));
  }, [gh.data, repoQuery]);
  const wsDirs = useMemo(() => {
    const items: any[] = dirs.data?.dirs || [];
    const q = dirQuery.trim().toLowerCase();
    return !q ? items : items.filter((d) => [d.name, d.rel].some((x) => String(x || '').toLowerCase().includes(q)));
  }, [dirs.data, dirQuery]);

  const provs: any[] = providers?.providers || [];
  const selProv = provs.find((p) => p.id === f.defaultProvider) || null;

  const pickRepo = (r: any) => setF((c) => ({ ...c, repo: r.fullName, repoUrl: '', branch: r.defaultBranch || c.branch || 'main', name: c.name.trim() ? c.name : r.name, slug: slugTouched ? c.slug : slugifyProject(r.name) }));
  const pickDir = (d: any) => { if (d.linkedProjectId) return; setF((c) => ({ ...c, workdir: d.rel || d.name, name: c.name.trim() ? c.name : d.name, slug: slugTouched ? c.slug : slugifyProject(d.name) })); };

  const applyImport = () => {
    const { entries, invalid } = parseDotEnvText(importText);
    if (!entries.length) return toast('Nenhuma variável válida encontrada no .env.', 'err');
    const savedKeys = new Set(savedEnvs.map((x) => x.key));
    const upd = new Map<string, string>();
    const add: { key: string; value: string }[] = [];
    for (const e of entries) (savedKeys.has(e.key) ? upd.set(e.key, e.value) : add.push(e));
    if (upd.size) setSavedEnvs((cur) => cur.map((it) => (upd.has(it.key) ? { ...it, replacing: true, deleted: false, newValue: upd.get(it.key)! } : it)));
    if (add.length) {
      setNewEnvs((cur) => {
        const next = cur.filter((x) => x.key.trim() || x.value);
        for (const e of add) {
          const i = next.findIndex((x) => x.key.trim().toUpperCase() === e.key);
          if (i >= 0) next[i] = { ...next[i], key: e.key, value: e.value }; else next.push({ id: ++seq.current, key: e.key, value: e.value, show: false });
        }
        return next;
      });
    }
    setImportText(''); setImportOpen(false);
    toast(`${entries.length} variáveis adicionadas` + (invalid.length ? ` · ${invalid.length} chave(s) inválida(s) ignorada(s).` : ''));
  };
  const pickEnvFile = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ['text/*', 'application/octet-stream'], copyToCacheDirectory: true });
      if (r.canceled || !r.assets?.[0]) return;
      const text = await (await fetch(r.assets[0].uri)).text();
      setImportText(text);
    } catch (e: any) { toast(e?.message || 'Não foi possível ler o arquivo', 'err'); }
  };

  const canSubmit = useMemo(() => {
    if (saving || !f.name.trim()) return false;
    if (!editing) {
      if (f.mode === 'github' && !(manualRepo ? f.repoUrl.trim() : f.repo.trim())) return false;
      if (f.mode === 'existing' && !f.workdir.trim()) return false;
    }
    return true;
  }, [saving, f, editing, manualRepo]);

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true); setFormErr('');
    try {
      const varsToSave: Record<string, string> = {};
      for (const it of savedEnvs) if (!it.deleted && it.replacing && it.newValue !== '') varsToSave[it.key] = it.newValue;
      for (const row of newEnvs) { const k = row.key.trim().toUpperCase(); if (k) varsToSave[k] = row.value; }
      const keysToDelete = savedEnvs.filter((it) => it.deleted).map((it) => it.key);
      const common = { name: f.name.trim(), description: f.description.trim(), emoji: f.emoji.trim() || '📁', color: f.color, instructions: f.instructions, defaultBot: f.defaultBot, defaultProvider: f.defaultProvider, defaultModel: f.defaultProvider ? f.defaultModel : '' };
      let result: any;
      if (editing) result = await projectsApi.patch(initial.id, common);
      else {
        const body: any = { ...common, slug: effectiveSlug || undefined, mode: f.mode };
        if (f.mode === 'github') {
          const v = manualRepo ? f.repoUrl.trim() : f.repo.trim();
          body.repo = v;
          if (/^https?:\/\//i.test(v)) body.repoUrl = v;
          if (f.branch.trim()) body.branch = f.branch.trim();
        } else if (f.mode === 'existing') body.workdir = f.workdir.trim();
        else body.initGit = Boolean(f.initGit);
        result = await projectsApi.add(body);
      }
      const pid = result?.id || initial?.id;
      const envErrors: string[] = [];
      if (pid) for (const key of keysToDelete) { try { await projectsApi.deleteEnv(pid, key); } catch (e: any) { envErrors.push(`${key}: ${e.message}`); } }
      if (pid && Object.keys(varsToSave).length) { try { await projectsApi.setEnv(pid, { vars: varsToSave }); } catch (e: any) { envErrors.push(e.message); } }
      haptic('medium');
      if (envErrors.length) toast(`Projeto salvo, mas houve erro ao salvar variáveis: ${envErrors.join('; ')}`, 'err');
      else toast(editing ? 'Projeto atualizado' : 'Projeto criado');
      onSaved?.(result); onClose();
    } catch (e: any) { setFormErr(e.message || 'Erro ao salvar projeto'); toast(e.message || 'Erro ao salvar projeto', 'err'); setSaving(false); }
  };

  const patchSaved = (key: string, p: Partial<Saved>) => setSavedEnvs((cur) => cur.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const patchNew = (id: number, p: Partial<NewEnv>) => setNewEnvs((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));

  return (
    <Sheet visible title={editing ? `Editar ${initial.name}` : 'Novo projeto'} onClose={onClose} full>
      <ErrorLine error={formErr || undefined} />
      <Label>Nome</Label>
      <TextInput style={kitStyles.input} value={f.name} onChangeText={set('name')} maxLength={60} placeholder="Ex.: Celeste Care" placeholderTextColor={ph} autoFocus={!editing} />
      <Label>Descrição</Label>
      <TextInput style={kitStyles.input} value={f.description} onChangeText={set('description')} maxLength={200} placeholder="App de acompanhamento pediátrico" placeholderTextColor={ph} />
      <Label>Ícone</Label>
      <View style={kitStyles.row}>
        <ProjectTile project={{ emoji: f.emoji, color: f.color }} size={34} />
        <TextInput style={[kitStyles.input, { width: 70, textAlign: 'center' }]} value={f.emoji} onChangeText={set('emoji')} maxLength={8} />
      </View>
      <View style={kitStyles.wrap}>{PROJECT_EMOJIS.map((x) => <Chip key={x} label={x} on={f.emoji === x} onPress={() => set('emoji')(x)} />)}</View>
      <Label>Cor</Label>
      <View style={kitStyles.wrap}>
        {PROJECT_COLORS.map((c) => <Pressable key={c} onPress={() => set('color')(c)} accessibilityLabel={c} style={[s.dot, { backgroundColor: c }, f.color === c && { borderColor: theme.text, borderWidth: 3 }]} />)}
      </View>
      <Label>Instruções do projeto</Label>
      <TextInput style={[kitStyles.input, { minHeight: 90, textAlignVertical: 'top' }]} multiline value={f.instructions} onChangeText={set('instructions')} placeholder="Ex.: Sempre rode npm test antes de concluir. Banco local é Postgres 17." placeholderTextColor={ph} />
      <Text style={kitStyles.muted}>Aplicadas automaticamente em todas as conversas deste projeto.</Text>

      <View style={s.box}>
        <View style={kitStyles.row}><Ionicons name="git-branch-outline" size={16} color={theme.accent} /><Text style={s.boxTitle}>Repositório GitHub & Workspace</Text></View>
        {editing ? (
          <View style={{ gap: 4 }}>
            <Text style={kitStyles.muted}>Pasta local</Text><Text selectable style={s.mono}>{projectWorkdirDisplay(initial)}</Text>
            {projectRepoFullName(initial) ? <><Text style={kitStyles.muted}>Repositório</Text><Text selectable style={s.mono}>{projectRepoFullName(initial)}{projectBranch(initial) ? ` (${projectBranch(initial)})` : ''}</Text></> : null}
            <Text style={kitStyles.muted}>A pasta local e o identificador são fixos após a criação.</Text>
          </View>
        ) : (
          <>
            <View style={kitStyles.wrap}>{(['github', 'existing', 'local'] as const).map((m) => <Chip key={m} label={MODE_LABEL[m]} on={f.mode === m} onPress={() => set('mode')(m)} />)}</View>
            {f.mode === 'github' ? (
              <View style={{ gap: 8 }}>
                {gh.data?.authenticated === false ? <Text style={{ color: theme.warn, fontSize: 12.5 }}>⚠ {gh.data.error || 'GitHub CLI (gh) não autenticado — você ainda pode informar uma URL pública ou criar pasta local.'}</Text> : null}
                <ErrorLine error={gh.error || undefined} onRetry={() => loadGh(true)} />
                {!manualRepo ? (
                  <>
                    <View style={kitStyles.row}>
                      <TextInput style={[kitStyles.input, { flex: 1 }]} value={repoQuery} onChangeText={setRepoQuery} placeholder="Filtrar repositórios do GitHub…" placeholderTextColor={ph} autoCapitalize="none" />
                      <SmallBtn icon="refresh" busy={gh.loading} onPress={() => loadGh(true)} />
                    </View>
                    <View style={s.list}>
                      {gh.loading && !gh.data ? <ActivityIndicator color={theme.accent} style={{ margin: 14 }} /> : null}
                      {!gh.loading && !ghRepos.length ? <Text style={[kitStyles.muted, { padding: 14, textAlign: 'center' }]}>Nenhum repositório encontrado.</Text> : null}
                      <ScrollView nestedScrollEnabled style={{ maxHeight: 240 }}>
                        {ghRepos.map((r) => (
                          <Pressable key={r.fullName} onPress={() => pickRepo(r)} style={[s.item, f.repo === r.fullName && { backgroundColor: theme.accent + '22' }]}>
                            <View style={{ flex: 1, gap: 2 }}>
                              <View style={kitStyles.wrap}>
                                <Text style={s.mono} numberOfLines={1}>{r.fullName}</Text>
                                {r.private ? <Badge>privado</Badge> : null}
                                {r.language ? <Text style={kitStyles.muted}>{r.language}</Text> : null}
                                {r.linkedProjectId ? <Badge kind="ok">já vinculado</Badge> : null}
                              </View>
                              {r.description ? <Text style={kitStyles.muted} numberOfLines={1}>{r.description}</Text> : null}
                            </View>
                            {f.repo === r.fullName ? <Ionicons name="checkmark" size={18} color={theme.accent} /> : null}
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                    <Pressable onPress={() => setManualRepo(true)}><Text style={{ color: theme.accent, fontSize: 13 }}>Ou informar URL manualmente</Text></Pressable>
                  </>
                ) : (
                  <>
                    <Label>URL ou owner/repo no GitHub</Label>
                    <TextInput style={[kitStyles.input, s.mono]} value={f.repoUrl} onChangeText={set('repoUrl')} autoCapitalize="none" autoCorrect={false} placeholder="https://github.com/usuario/repositorio" placeholderTextColor={ph} />
                    {gh.data?.authenticated !== false ? <Pressable onPress={() => setManualRepo(false)}><Text style={{ color: theme.accent, fontSize: 13 }}>Voltar para lista do GitHub</Text></Pressable> : null}
                  </>
                )}
                <Label>Branch</Label>
                <TextInput style={[kitStyles.input, s.mono]} value={f.branch} onChangeText={set('branch')} autoCapitalize="none" placeholder="main" placeholderTextColor={ph} />
                <Label>Identificador (pasta)</Label>
                <TextInput style={[kitStyles.input, s.mono]} value={slugTouched ? f.slug : effectiveSlug} onChangeText={(v) => { setSlugTouched(true); set('slug')(v); }} autoCapitalize="none" placeholder="meu-projeto" placeholderTextColor={ph} />
                <Text style={kitStyles.muted}>Pasta destino: /home/node/workspace/projects/{effectiveSlug || 'meu-projeto'}</Text>
              </View>
            ) : null}
            {f.mode === 'existing' ? (
              <View style={{ gap: 8 }}>
                <ErrorLine error={dirs.error || undefined} onRetry={loadDirs} />
                <View style={kitStyles.row}>
                  <TextInput style={[kitStyles.input, { flex: 1 }]} value={dirQuery} onChangeText={setDirQuery} placeholder="Filtrar…" placeholderTextColor={ph} autoCapitalize="none" />
                  <SmallBtn icon="refresh" busy={dirs.loading} onPress={loadDirs} />
                </View>
                <View style={s.list}>
                  {dirs.loading && !dirs.data ? <ActivityIndicator color={theme.accent} style={{ margin: 14 }} /> : null}
                  {!dirs.loading && !wsDirs.length ? <Text style={[kitStyles.muted, { padding: 14, textAlign: 'center' }]}>Nenhuma pasta disponível encontrada no workspace.</Text> : null}
                  <ScrollView nestedScrollEnabled style={{ maxHeight: 240 }}>
                    {wsDirs.map((d) => {
                      const rel = d.rel || d.name;
                      const linked = Boolean(d.linkedProjectId);
                      const selected = f.workdir === rel;
                      return (
                        <Pressable key={rel} disabled={linked} onPress={() => pickDir(d)} style={[s.item, selected && { backgroundColor: theme.accent + '22' }, linked && { opacity: 0.5 }]}>
                          <Ionicons name="folder-outline" size={16} color={theme.muted} />
                          <View style={[kitStyles.wrap, { flex: 1 }]}><Text style={s.mono} numberOfLines={1}>{rel}</Text>{d.isGit ? <Badge>git</Badge> : null}{linked ? <Badge kind="ok">já vinculado</Badge> : null}</View>
                          {selected ? <Ionicons name="checkmark" size={18} color={theme.accent} /> : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
                <Label>Pasta no workspace</Label>
                <TextInput style={[kitStyles.input, s.mono]} value={f.workdir} onChangeText={set('workdir')} autoCapitalize="none" placeholder="Ex.: agent-control-panel" placeholderTextColor={ph} />
                <Text style={kitStyles.muted}>Caminho relativo a /home/node/workspace.</Text>
              </View>
            ) : null}
            {f.mode === 'local' ? (
              <View style={{ gap: 8 }}>
                <Label>Identificador (pasta)</Label>
                <TextInput style={[kitStyles.input, s.mono]} value={slugTouched ? f.slug : effectiveSlug} onChangeText={(v) => { setSlugTouched(true); set('slug')(v); }} autoCapitalize="none" placeholder="meu-projeto" placeholderTextColor={ph} />
                <Text style={kitStyles.muted}>Pasta destino: /home/node/workspace/projects/{effectiveSlug || 'meu-projeto'}</Text>
                <View style={kitStyles.row}><Switch value={Boolean(f.initGit)} onValueChange={(v) => setF((c) => ({ ...c, initGit: v }))} /><Text style={{ color: theme.text, flex: 1 }}>Inicializar repositório Git (git init)</Text></View>
              </View>
            ) : null}
          </>
        )}
      </View>

      <View style={s.box}>
        <Pressable style={kitStyles.row} onPress={() => setShowDefaults((v) => !v)}>
          <Ionicons name="settings-outline" size={15} color={theme.accent} /><Text style={[s.boxTitle, { flex: 1 }]}>Padrões de execução (opcional)</Text>
          <Ionicons name={showDefaults ? 'chevron-up' : 'chevron-down'} size={16} color={theme.muted} />
        </Pressable>
        {showDefaults ? (
          <View style={{ gap: 8 }}>
            <Label>Bot padrão</Label>
            <View style={kitStyles.wrap}>
              <Chip label="Herdar" on={!f.defaultBot} onPress={() => set('defaultBot')('')} />
              {(bots || []).map((b) => <Chip key={b.id} label={`${b.emoji || ''} ${b.name}`.trim()} on={f.defaultBot === b.id} onPress={() => set('defaultBot')(b.id)} />)}
            </View>
            <Label>Provider padrão</Label>
            <View style={kitStyles.wrap}>
              <Chip label="Herdar" on={!f.defaultProvider} onPress={() => setF((c) => ({ ...c, defaultProvider: '', defaultModel: '' }))} />
              {provs.filter((p) => p.installed).map((p) => <Chip key={p.id} label={p.name} on={f.defaultProvider === p.id} onPress={() => setF((c) => ({ ...c, defaultProvider: p.id, defaultModel: '' }))} />)}
            </View>
            {selProv ? (
              <>
                <Label>Modelo padrão</Label>
                <View style={kitStyles.wrap}>
                  <Chip label="Herdar" on={!f.defaultModel} onPress={() => set('defaultModel')('')} />
                  {(selProv.models || []).map((m: any) => <Chip key={m.id} label={m.label} on={f.defaultModel === m.id} onPress={() => set('defaultModel')(m.id)} />)}
                </View>
              </>
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={s.box}>
        <View style={kitStyles.row}>
          <Ionicons name="lock-closed-outline" size={15} color={theme.accent} /><Text style={[s.boxTitle, { flex: 1 }]}>Variáveis de ambiente</Text><Badge kind="ok">AES-256-GCM</Badge>
          <SmallBtn icon="cloud-upload-outline" label="Importar .env" onPress={() => setImportOpen((o) => !o)} />
        </View>
        {importOpen ? (
          <View style={{ gap: 8 }}>
            <SmallBtn icon="document-outline" label="Escolher arquivo .env" onPress={pickEnvFile} />
            <TextInput style={[kitStyles.input, s.mono, { minHeight: 90, textAlignVertical: 'top' }]} multiline value={importText} onChangeText={setImportText} autoCapitalize="none" autoCorrect={false} placeholder={'DATABASE_URL=postgres://...\nAPI_KEY=sk-...'} placeholderTextColor={ph} />
            <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
              <SmallBtn label="Cancelar" onPress={() => { setImportOpen(false); setImportText(''); }} />
              <SmallBtn variant="primary" label="Aplicar" disabled={!importText.trim()} onPress={applyImport} />
            </View>
          </View>
        ) : null}
        <ErrorLine error={envLoadErr || undefined} />
        {envLoading ? <ActivityIndicator color={theme.accent} /> : null}
        {!envLoading && !savedEnvs.length && !newEnvs.length ? <Text style={kitStyles.muted}>Nenhuma variável configurada.</Text> : null}
        {savedEnvs.map((it) => (
          <View key={it.key} style={[s.envRow, it.deleted && { opacity: 0.55 }]}>
            <Text style={[s.mono, { fontWeight: '800' }]}>{it.key}</Text>
            {it.deleted ? <Text style={kitStyles.muted}>Será removida ao salvar</Text>
              : it.replacing ? <TextInput style={[kitStyles.input, s.mono]} secureTextEntry={!it.show} value={it.newValue} onChangeText={(v) => patchSaved(it.key, { newValue: v })} autoCapitalize="none" autoCorrect={false} placeholder="Valor secreto…" placeholderTextColor={ph} />
              : <Text style={[kitStyles.muted, s.mono]}>{it.hint || '•••••••• (salva)'}</Text>}
            <View style={kitStyles.wrap}>
              {it.deleted ? <SmallBtn icon="arrow-undo" label="Desfazer" onPress={() => patchSaved(it.key, { deleted: false })} /> : (
                <>
                  {it.replacing ? (
                    <>
                      <SmallBtn icon={it.show ? 'eye-off-outline' : 'eye-outline'} onPress={() => patchSaved(it.key, { show: !it.show })} />
                      <SmallBtn icon="close" label="Cancelar" onPress={() => patchSaved(it.key, { replacing: false, newValue: '', show: false })} />
                    </>
                  ) : <SmallBtn icon="create-outline" label="Substituir valor" onPress={() => patchSaved(it.key, { replacing: true })} />}
                  <SmallBtn icon="trash-outline" variant="danger" onPress={() => patchSaved(it.key, { deleted: true, replacing: false, newValue: '' })} />
                </>
              )}
            </View>
          </View>
        ))}
        {newEnvs.map((row) => (
          <View key={row.id} style={s.envRow}>
            <TextInput style={[kitStyles.input, s.mono]} value={row.key} onChangeText={(v) => patchNew(row.id, { key: v.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} autoCapitalize="characters" autoCorrect={false} placeholder="CHAVE_EXEMPLO" placeholderTextColor={ph} />
            <TextInput style={[kitStyles.input, s.mono]} secureTextEntry={!row.show} value={row.value} onChangeText={(v) => patchNew(row.id, { value: v })} autoCapitalize="none" autoCorrect={false} placeholder="Valor secreto…" placeholderTextColor={ph} />
            <View style={kitStyles.wrap}>
              <SmallBtn icon={row.show ? 'eye-off-outline' : 'eye-outline'} onPress={() => patchNew(row.id, { show: !row.show })} />
              <SmallBtn icon="trash-outline" variant="danger" onPress={() => setNewEnvs((cur) => cur.filter((x) => x.id !== row.id))} />
            </View>
          </View>
        ))}
        <SmallBtn icon="add" label="Adicionar variável" onPress={() => setNewEnvs((cur) => [...cur, { id: ++seq.current, key: '', value: '', show: false }])} />
      </View>

      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label={saving ? (f.mode === 'github' && !editing ? 'Clonando…' : 'Salvando…') : 'Salvar'} busy={saving} disabled={!canSubmit} onPress={submit} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 0 },
  box: { gap: 10, padding: 12, borderRadius: 14, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.border },
  boxTitle: { color: theme.text, fontWeight: '800', fontSize: 13.5 },
  mono: { color: theme.text, fontFamily: 'monospace', fontSize: 12.5 },
  list: { borderRadius: 12, backgroundColor: theme.bg, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  envRow: { gap: 6, padding: 10, borderRadius: 12, backgroundColor: theme.bg },
});
