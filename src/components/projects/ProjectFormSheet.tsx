// Criar/editar projeto: identidade, instruções, repo GitHub / pasta existente / pasta nova, padrões e variáveis (.env).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Card, SegmentedControl } from '@/components/ui';
import { projectsApi } from '@/lib/projects/api';
import { PROJECT_COLORS, PROJECT_EMOJIS, parseDotEnvText, projectBranch, projectRepoFullName, projectWorkdirDisplay, slugifyProject } from '@/lib/projects/projects';
import { Badge, Chip, ErrorLine, Label, Sheet, SmallBtn, haptic, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import { ProjectTile } from './parts';

type Saved = { key: string; hint?: string; replacing: boolean; newValue: string; show: boolean; deleted: boolean };
type NewEnv = { id: number; key: string; value: string; show: boolean };

export default function ProjectFormSheet({ initial, initialSection, bots, providers, onClose, onSaved }: {
  initial: any; initialSection?: string; bots?: any[] | null; providers?: any; onClose: () => void; onSaved?: (r: any) => void;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const editing = Boolean(initial?.id);
  const monoStyle = { color: t.text, fontFamily: mono, fontSize: 12.5 } as const;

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
    if (f.mode === 'github' && !gh.loaded && !gh.loading) {
      const raf = requestAnimationFrame(() => void loadGh(false));
      return () => cancelAnimationFrame(raf);
    }
    if (f.mode === 'existing' && !dirs.loaded && !dirs.loading) {
      const raf = requestAnimationFrame(() => void loadDirs());
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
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
    const raf = requestAnimationFrame(() => {
      if (cancel) return;
      setEnvLoading(true);
      projectsApi.envs(initial.id)
        .then((res) => { if (!cancel) { setSavedEnvs((res?.items || []).map((it: any) => ({ ...it, replacing: false, newValue: '', show: false, deleted: false }))); setEnvLoadErr(''); } })
        .catch((e) => { if (!cancel) setEnvLoadErr(e.message); })
        .finally(() => { if (!cancel) setEnvLoading(false); });
    });
    return () => { cancel = true; cancelAnimationFrame(raf); };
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

  const pickRepo = (r: any) => {
    glassHaptic.selection();
    setF((c) => ({ ...c, repo: r.fullName, repoUrl: '', branch: r.defaultBranch || c.branch || 'main', name: c.name.trim() ? c.name : r.name, slug: slugTouched ? c.slug : slugifyProject(r.name) }));
  };
  const pickDir = (d: any) => {
    if (d.linkedProjectId) return;
    glassHaptic.selection();
    setF((c) => ({ ...c, workdir: d.rel || d.name, name: c.name.trim() ? c.name : d.name, slug: slugTouched ? c.slug : slugifyProject(d.name) }));
  };

  const applyImport = () => {
    const { entries, invalid } = parseDotEnvText(importText);
    if (!entries.length) return toast('Nenhuma variável válida encontrada no .env.', 'err');
    const savedKeys = new Set(savedEnvs.map((x) => x.key));
    const upd = new Map<string, string>();
    const add: { key: string; value: string }[] = [];
    for (const e of entries) {
      if (savedKeys.has(e.key)) upd.set(e.key, e.value);
      else add.push(e);
    }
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
      <TextInput style={ops.input} value={f.name} onChangeText={set('name')} maxLength={60} placeholder="Ex.: Celeste Care" placeholderTextColor={t.muted} autoFocus={!editing} />
      <Label>Descrição</Label>
      <TextInput style={ops.input} value={f.description} onChangeText={set('description')} maxLength={200} placeholder="App de acompanhamento pediátrico" placeholderTextColor={t.muted} />
      <Label>Ícone</Label>
      <View style={kitStyles.row}>
        <ProjectTile project={{ emoji: f.emoji, color: f.color }} size={34} />
        <TextInput style={[ops.input, { width: 70, textAlign: 'center' }]} value={f.emoji} onChangeText={set('emoji')} maxLength={8} />
      </View>
      <View style={kitStyles.wrap}>{PROJECT_EMOJIS.map((x) => <Chip key={x} label={x} on={f.emoji === x} onPress={() => set('emoji')(x)} />)}</View>
      <Label>Cor</Label>
      <View style={kitStyles.wrap}>
        {PROJECT_COLORS.map((c) => (
          <Pressable
            key={c}
            onPress={() => { glassHaptic.selection(); set('color')(c); }}
            accessibilityLabel={c}
            style={[s.dot, { backgroundColor: c }, f.color === c && { borderColor: t.text, borderWidth: 3 }]}
          />
        ))}
      </View>
      <Label>Instruções do projeto</Label>
      <TextInput style={[ops.input, { minHeight: 90, textAlignVertical: 'top' }]} multiline autoFocus={initialSection === 'instructions'} value={f.instructions} onChangeText={set('instructions')} placeholder="Ex.: Sempre rode npm test antes de concluir. Banco local é Postgres 17." placeholderTextColor={t.muted} />
      <Text style={ops.muted}>Aplicadas automaticamente em todas as conversas deste projeto.</Text>

      <Card style={[{ gap: 10 }, initialSection === 'env' && { borderColor: t.accent, borderWidth: 1.5 }]}>
        <View style={kitStyles.row}>
          <NativeIcon sf="arrow.triangle.branch" fallback="git-branch-outline" size={16} color={t.accent} weight="semibold" />
          <Text style={[s.boxTitle, { color: t.text }]}>Repositório GitHub & Workspace</Text>
        </View>
        {editing ? (
          <View style={{ gap: 4 }}>
            <Text style={ops.muted}>Pasta local</Text>
            <Text selectable style={monoStyle}>{projectWorkdirDisplay(initial)}</Text>
            {projectRepoFullName(initial) ? (
              <>
                <Text style={ops.muted}>Repositório</Text>
                <Text selectable style={monoStyle}>{projectRepoFullName(initial)}{projectBranch(initial) ? ` (${projectBranch(initial)})` : ''}</Text>
              </>
            ) : null}
            <Text style={ops.muted}>A pasta local e o identificador são fixos após a criação.</Text>
          </View>
        ) : (
          <>
            <SegmentedControl
              value={f.mode as 'github' | 'existing' | 'local'}
              onChange={(m) => set('mode')(m)}
              options={[
                { value: 'github', label: 'GitHub' },
                { value: 'existing', label: 'Existente' },
                { value: 'local', label: 'Nova pasta' },
              ]}
            />
            {f.mode === 'github' ? (
              <View style={{ gap: 8 }}>
                {gh.data?.authenticated === false ? (
                  <View style={kitStyles.row}>
                    <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning-outline" size={15} color={t.warn} />
                    <Text style={{ color: t.warn, fontSize: 12.5, flex: 1 }}>
                      {gh.data.error || 'GitHub CLI (gh) não autenticado — você ainda pode informar uma URL pública ou criar pasta local.'}
                    </Text>
                  </View>
                ) : null}
                <ErrorLine error={gh.error || undefined} onRetry={() => loadGh(true)} />
                {!manualRepo ? (
                  <>
                    <View style={kitStyles.row}>
                      <TextInput style={[ops.input, { flex: 1 }]} value={repoQuery} onChangeText={setRepoQuery} placeholder="Filtrar repositórios do GitHub…" placeholderTextColor={t.muted} autoCapitalize="none" />
                      <SmallBtn icon="refresh" busy={gh.loading} onPress={() => loadGh(true)} />
                    </View>
                    <View style={[s.list, { backgroundColor: t.sunken }]}>
                      {gh.loading && !gh.data ? <ActivityIndicator color={t.accent} style={{ margin: 14 }} /> : null}
                      {!gh.loading && !ghRepos.length ? <Text style={[ops.muted, { padding: 14, textAlign: 'center' }]}>Nenhum repositório encontrado.</Text> : null}
                      <ScrollView nestedScrollEnabled style={{ maxHeight: 240 }}>
                        {ghRepos.map((r) => (
                          <Pressable key={r.fullName} onPress={() => pickRepo(r)} style={[s.item, f.repo === r.fullName && { backgroundColor: t.accent + '22' }]}>
                            <View style={{ flex: 1, gap: 2 }}>
                              <View style={kitStyles.wrap}>
                                <Text style={monoStyle} numberOfLines={1}>{r.fullName}</Text>
                                {r.private ? <Badge>privado</Badge> : null}
                                {r.language ? <Text style={ops.muted}>{r.language}</Text> : null}
                                {r.linkedProjectId ? <Badge kind="ok">já vinculado</Badge> : null}
                              </View>
                              {r.description ? <Text style={ops.muted} numberOfLines={1}>{r.description}</Text> : null}
                            </View>
                            {f.repo === r.fullName ? <NativeIcon sf="checkmark" fallback="checkmark" size={16} color={t.accent} weight="bold" /> : null}
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                    <Pressable onPress={() => setManualRepo(true)}><Text style={{ color: t.accent, fontSize: 13.5, fontWeight: '500' }}>Ou informar URL manualmente</Text></Pressable>
                  </>
                ) : (
                  <>
                    <Label>URL ou owner/repo no GitHub</Label>
                    <TextInput style={[ops.input, monoStyle]} value={f.repoUrl} onChangeText={set('repoUrl')} autoCapitalize="none" autoCorrect={false} placeholder="https://github.com/usuario/repositorio" placeholderTextColor={t.muted} />
                    {gh.data?.authenticated !== false ? <Pressable onPress={() => setManualRepo(false)}><Text style={{ color: t.accent, fontSize: 13.5, fontWeight: '500' }}>Voltar para lista do GitHub</Text></Pressable> : null}
                  </>
                )}
                <Label>Branch</Label>
                <TextInput style={[ops.input, monoStyle]} value={f.branch} onChangeText={set('branch')} autoCapitalize="none" placeholder="main" placeholderTextColor={t.muted} />
                <Label>Identificador (pasta)</Label>
                <TextInput style={[ops.input, monoStyle]} value={slugTouched ? f.slug : effectiveSlug} onChangeText={(v) => { setSlugTouched(true); set('slug')(v); }} autoCapitalize="none" placeholder="meu-projeto" placeholderTextColor={t.muted} />
                <Text style={ops.muted}>Pasta destino: /home/node/workspace/projects/{effectiveSlug || 'meu-projeto'}</Text>
              </View>
            ) : null}
            {f.mode === 'existing' ? (
              <View style={{ gap: 8 }}>
                <ErrorLine error={dirs.error || undefined} onRetry={loadDirs} />
                <View style={kitStyles.row}>
                  <TextInput style={[ops.input, { flex: 1 }]} value={dirQuery} onChangeText={setDirQuery} placeholder="Filtrar…" placeholderTextColor={t.muted} autoCapitalize="none" />
                  <SmallBtn icon="refresh" busy={dirs.loading} onPress={loadDirs} />
                </View>
                <View style={[s.list, { backgroundColor: t.sunken }]}>
                  {dirs.loading && !dirs.data ? <ActivityIndicator color={t.accent} style={{ margin: 14 }} /> : null}
                  {!dirs.loading && !wsDirs.length ? <Text style={[ops.muted, { padding: 14, textAlign: 'center' }]}>Nenhuma pasta disponível encontrada no workspace.</Text> : null}
                  <ScrollView nestedScrollEnabled style={{ maxHeight: 240 }}>
                    {wsDirs.map((d) => {
                      const rel = d.rel || d.name;
                      const linked = Boolean(d.linkedProjectId);
                      const selected = f.workdir === rel;
                      return (
                        <Pressable key={rel} disabled={linked} onPress={() => pickDir(d)} style={[s.item, selected && { backgroundColor: t.accent + '22' }, linked && { opacity: 0.5 }]}>
                          <NativeIcon sf="folder" fallback="folder-outline" size={16} color={t.muted} />
                          <View style={[kitStyles.wrap, { flex: 1 }]}>
                            <Text style={monoStyle} numberOfLines={1}>{rel}</Text>
                            {d.isGit ? <Badge>git</Badge> : null}
                            {linked ? <Badge kind="ok">já vinculado</Badge> : null}
                          </View>
                          {selected ? <NativeIcon sf="checkmark" fallback="checkmark" size={16} color={t.accent} weight="bold" /> : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
                <Label>Pasta no workspace</Label>
                <TextInput style={[ops.input, monoStyle]} value={f.workdir} onChangeText={set('workdir')} autoCapitalize="none" placeholder="Ex.: agent-control-panel" placeholderTextColor={t.muted} />
                <Text style={ops.muted}>Caminho relativo a /home/node/workspace.</Text>
              </View>
            ) : null}
            {f.mode === 'local' ? (
              <View style={{ gap: 8 }}>
                <Label>Identificador (pasta)</Label>
                <TextInput style={[ops.input, monoStyle]} value={slugTouched ? f.slug : effectiveSlug} onChangeText={(v) => { setSlugTouched(true); set('slug')(v); }} autoCapitalize="none" placeholder="meu-projeto" placeholderTextColor={t.muted} />
                <Text style={ops.muted}>Pasta destino: /home/node/workspace/projects/{effectiveSlug || 'meu-projeto'}</Text>
                <View style={kitStyles.row}>
                  <Switch value={Boolean(f.initGit)} onValueChange={(v) => setF((c) => ({ ...c, initGit: v }))} />
                  <Text style={{ color: t.text, flex: 1 }}>Inicializar repositório Git (git init)</Text>
                </View>
              </View>
            ) : null}
          </>
        )}
      </Card>

      <Card style={[{ gap: 10 }, initialSection === 'env' && { borderColor: t.accent, borderWidth: 1.5 }]}>
        <Pressable style={kitStyles.row} onPress={() => { glassHaptic.selection(); setShowDefaults((v) => !v); }}>
          <NativeIcon sf="gearshape" fallback="settings-outline" size={16} color={t.accent} weight="semibold" />
          <Text style={[s.boxTitle, { color: t.text, flex: 1 }]}>Padrões de execução (opcional)</Text>
          <NativeIcon sf={showDefaults ? 'chevron.up' : 'chevron.down'} fallback={showDefaults ? 'chevron-up' : 'chevron-down'} size={15} color={t.muted} weight="semibold" />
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
      </Card>

      <Card style={[{ gap: 10 }, initialSection === 'env' && { borderColor: t.accent, borderWidth: 1.5 }]}>
        <View style={kitStyles.row}>
          <NativeIcon sf="lock.fill" fallback="lock-closed-outline" size={15} color={t.accent} weight="semibold" />
          <Text style={[s.boxTitle, { color: t.text, flex: 1 }]}>Variáveis de ambiente</Text>
          <Badge kind="ok">AES-256-GCM</Badge>
          <SmallBtn icon="cloud-upload-outline" sf="icloud.and.arrow.up" label="Importar .env" onPress={() => setImportOpen((o) => !o)} />
        </View>
        {importOpen ? (
          <View style={{ gap: 8 }}>
            <SmallBtn icon="document-outline" sf="doc" label="Escolher arquivo .env" onPress={pickEnvFile} />
            <TextInput style={[ops.input, monoStyle, { minHeight: 90, textAlignVertical: 'top' }]} multiline value={importText} onChangeText={setImportText} autoCapitalize="none" autoCorrect={false} placeholder={'DATABASE_URL=postgres://...\nAPI_KEY=sk-...'} placeholderTextColor={t.muted} />
            <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
              <SmallBtn label="Cancelar" onPress={() => { setImportOpen(false); setImportText(''); }} />
              <SmallBtn variant="primary" label="Aplicar" disabled={!importText.trim()} onPress={applyImport} />
            </View>
          </View>
        ) : null}
        <ErrorLine error={envLoadErr || undefined} />
        {envLoading ? <ActivityIndicator color={t.accent} /> : null}
        {!envLoading && !savedEnvs.length && !newEnvs.length ? <Text style={ops.muted}>Nenhuma variável configurada.</Text> : null}
        {savedEnvs.map((it) => (
          <View key={it.key} style={[s.envRow, { backgroundColor: t.sunken }, it.deleted && { opacity: 0.55 }]}>
            <Text style={[monoStyle, { fontWeight: '700' }]}>{it.key}</Text>
            {it.deleted ? <Text style={ops.muted}>Será removida ao salvar</Text>
              : it.replacing ? <TextInput style={[ops.input, monoStyle, { backgroundColor: t.card }]} secureTextEntry={!it.show} value={it.newValue} onChangeText={(v) => patchSaved(it.key, { newValue: v })} autoCapitalize="none" autoCorrect={false} placeholder="Valor secreto…" placeholderTextColor={t.muted} />
              : <Text style={[ops.muted, { fontFamily: mono, fontSize: 12 }]}>{it.hint || '•••••••• (salva)'}</Text>}
            <View style={kitStyles.wrap}>
              {it.deleted ? <SmallBtn icon="arrow-undo" sf="arrow.uturn.backward" label="Desfazer" onPress={() => patchSaved(it.key, { deleted: false })} /> : (
                <>
                  {it.replacing ? (
                    <>
                      <SmallBtn icon={it.show ? 'eye-off-outline' : 'eye-outline'} sf={it.show ? 'eye.slash' : 'eye'} onPress={() => patchSaved(it.key, { show: !it.show })} />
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
          <View key={row.id} style={[s.envRow, { backgroundColor: t.sunken }]}>
            <TextInput style={[ops.input, monoStyle, { backgroundColor: t.card }]} value={row.key} onChangeText={(v) => patchNew(row.id, { key: v.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} autoCapitalize="characters" autoCorrect={false} placeholder="CHAVE_EXEMPLO" placeholderTextColor={t.muted} />
            <TextInput style={[ops.input, monoStyle, { backgroundColor: t.card }]} secureTextEntry={!row.show} value={row.value} onChangeText={(v) => patchNew(row.id, { value: v })} autoCapitalize="none" autoCorrect={false} placeholder="Valor secreto…" placeholderTextColor={t.muted} />
            <View style={kitStyles.wrap}>
              <SmallBtn icon={row.show ? 'eye-off-outline' : 'eye-outline'} sf={row.show ? 'eye.slash' : 'eye'} onPress={() => patchNew(row.id, { show: !row.show })} />
              <SmallBtn icon="trash-outline" variant="danger" onPress={() => setNewEnvs((cur) => cur.filter((x) => x.id !== row.id))} />
            </View>
          </View>
        ))}
        <SmallBtn icon="add" label="Adicionar variável" onPress={() => setNewEnvs((cur) => [...cur, { id: ++seq.current, key: '', value: '', show: false }])} />
      </Card>

      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label={saving ? (f.mode === 'github' && !editing ? 'Clonando…' : 'Salvando…') : 'Salvar'} busy={saving} disabled={!canSubmit} onPress={submit} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 0 },
  boxTitle: { fontWeight: '700', fontSize: 14.5 },
  list: { borderRadius: 14, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  envRow: { gap: 6, padding: 12, borderRadius: 14 },
});
