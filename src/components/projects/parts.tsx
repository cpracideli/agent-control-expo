// Peças compartilhadas de Projetos: tile, badges de git, detalhe, exclusão, mover conversa e contexto.
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Card } from '@/components/ui';
import { projectsApi } from '@/lib/projects/api';
import { projectBranch, projectRepoFullName, projectWorkdirDisplay } from '@/lib/projects/projects';
import { useNavigateScreen } from '@/lib/ops/nav';
import { ago, useLoad } from '@/lib/ops/util';
import { Badge, ErrorLine, Label, MenuRow, Sheet, SmallBtn, haptic, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';

export function ProjectTile({ project, size = 38 }: { project?: any; size?: number }) {
  const color = project?.color || '#5856d6';
  const radius = size <= 22 ? 6 : size <= 36 ? 10 : size >= 56 ? 18 : 12;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: color + '26', borderColor: color + '55', borderWidth: 1, alignItems: 'center', justifyContent: 'center' }}>
      {project?.emoji ? (
        <Text style={{ fontSize: Math.round(size * 0.5) }}>{project.emoji}</Text>
      ) : (
        <NativeIcon sf="arrow.triangle.branch" fallback="git-branch-outline" size={Math.round(size * 0.5)} color={color} weight="semibold" />
      )}
    </View>
  );
}

export function GitStatusBadges({ status, error }: { status?: any; error?: string }) {
  if (error) return <Badge kind="err">Erro git</Badge>;
  if (!status) return null;
  if (!status.isGit) return <Badge kind="muted">Pasta local sem Git</Badge>;
  const dirtyCount = (status.staged || 0) + (status.changed || 0) + (status.untracked || 0);
  return (
    <>
      {status.dirty ? <Badge kind="warn">{Math.max(1, dirtyCount)} alterações locais</Badge> : <Badge kind="ok">Limpo</Badge>}
      {status.behind > 0 ? <Badge kind="warn">{status.behind} atrás</Badge> : null}
      {status.ahead > 0 ? <Badge kind="muted">{status.ahead} à frente</Badge> : null}
    </>
  );
}

const copy = async (text: string, toast: (m: string) => void) => {
  glassHaptic.light();
  await Clipboard.setStringAsync(text);
  toast('Copiado');
};

// Hook de sincronização (git pull) compartilhado entre detalhe e contexto.
function useSync(id: string, onDone: () => void) {
  const toast = useToast();
  const [syncing, setSyncing] = useState(false);
  const [err, setErr] = useState('');
  const [autostash, setAutostash] = useState(false);
  const sync = async () => {
    setSyncing(true); setErr('');
    try { const r = await projectsApi.sync(id, { autostash }); haptic('medium'); toast('Repositório atualizado'); onDone(); return r; }
    catch (e: any) { setErr(e.message); if (e.status === 409) setAutostash(true); }
    finally { setSyncing(false); }
  };
  return { syncing, err, autostash, setAutostash, sync };
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      {title ? <Label>{title}</Label> : null}
      <Card style={{ gap: 10 }}>{children}</Card>
    </View>
  );
}

function EnvKeys({ keys }: { keys: string[] }) {
  const t = useTheme();
  return (
    <View style={kitStyles.wrap}>
      {keys.map((k) => (
        <View key={k} style={[s.chip, { backgroundColor: t.sunken }]}>
          <Text style={{ color: t.text, fontFamily: mono, fontSize: 12 }}>{k}</Text>
        </View>
      ))}
    </View>
  );
}

export function ProjectDetailSheet({ project, chats, botsById, onClose, onNewChat, onEdit, onTogglePin, onToggleArchive, onDelete, onSynced }: {
  project: any; chats: any[] | null; botsById: Record<string, any>; onClose: () => void; onNewChat: (p: any) => void;
  onEdit: (p: any, section?: string) => void; onTogglePin: (p: any) => void; onToggleArchive: (p: any) => void; onDelete: (p: any) => void; onSynced?: () => void;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const fullL = useLoad(() => projectsApi.get(project.id), [project.id]);
  const gitL = useLoad(() => projectsApi.gitStatus(project.id), [project.id]);
  const envL = useLoad(() => projectsApi.envs(project.id), [project.id]);
  const { syncing, err, autostash, setAutostash, sync } = useSync(project.id, () => { gitL.reload(); fullL.reload(); onSynced?.(); });
  const p = fullL.data || project;
  const workdir = projectWorkdirDisplay(p);
  const repoName = projectRepoFullName(p);
  const branch = gitL.data?.branch || projectBranch(p);
  const isGit = gitL.data?.isGit || Boolean(repoName);
  const linked = useMemo(() => (chats || []).filter((c) => c.kind === 'web' && !c.archived && c.projectId === p.id), [chats, p.id]);
  const envKeys: string[] = envL.data?.items?.map((x: any) => x.key) || p.envKeys || [];

  return (
    <Sheet visible title={p.name} onClose={onClose} full>
      <View style={kitStyles.row}>
        <ProjectTile project={p} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={kitStyles.wrap}>
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 17, letterSpacing: -0.2 }}>{p.name}</Text>
            {p.pinned ? <Badge>Fixado</Badge> : null}
            {p.archived ? <Badge kind="warn">Arquivados</Badge> : null}
          </View>
          <Text style={ops.muted}>{p.description || 'Sem descrição.'}</Text>
        </View>
      </View>
      <SmallBtn variant="primary" icon="add" label="Nova conversa neste projeto" block onPress={() => onNewChat(p)} />

      <Group title={`Conversas vinculadas (${linked.length})`}>
        {!linked.length ? <Text style={ops.muted}>Nenhuma conversa neste projeto ainda.</Text> : linked.map((c) => {
          const bot = c.bot && c.bot !== 'default' ? botsById[c.bot] : null;
          return (
            <Pressable
              key={c.id}
              style={[kitStyles.row, { paddingVertical: 4 }]}
              onPress={() => { glassHaptic.selection(); onClose(); navigateScreen('chat', { chat: String(c.id || '').replace(/^web:/, '') }); }}
            >
              {bot ? <BotAvatar bot={bot} size={28} /> : <NativeIcon sf="bubble.left" fallback="chatbubble-outline" size={20} color={t.muted} />}
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontWeight: '600', fontSize: 15 }} numberOfLines={1}>{c.title}</Text>
                <Text style={ops.muted} numberOfLines={1}>{[bot?.name, c.provider, `${c.totals?.runs || 0} msgs`, ago(c.lastAt || c.created)].filter(Boolean).join(' · ')}</Text>
              </View>
              <NativeIcon sf="chevron.right" fallback="chevron-forward" size={14} color={t.muted} weight="semibold" />
            </Pressable>
          );
        })}
      </Group>

      <Group title="Repositório & Workspace">
        {repoName ? <Kv k="Repositório" v={repoName} /> : null}
        {branch ? <Kv k="Branch" v={branch} /> : null}
        {workdir ? <Kv k="Pasta local" v={workdir} onCopy={() => copy(workdir, toast)} /> : null}
        {gitL.data?.lastCommit ? <Kv k="Último commit" v={`${gitL.data.lastCommit.shortHash} · ${gitL.data.lastCommit.message}`} /> : null}
        <View style={kitStyles.wrap}>
          {syncing ? <Badge kind="warn">Sincronizando…</Badge> : null}
          <GitStatusBadges status={gitL.data} error={gitL.error || err} />
          {p.lastSyncedAt ? <Text style={ops.muted}>Última sync {ago(p.lastSyncedAt)}</Text> : null}
        </View>
        {(gitL.data?.dirty || autostash) && isGit ? (
          <View style={kitStyles.row}>
            <Switch value={autostash} onValueChange={setAutostash} />
            <Text style={[ops.muted, { flex: 1 }]}>Guardar alterações locais (autostash)</Text>
          </View>
        ) : null}
        <ErrorLine error={err || gitL.error} onRetry={isGit ? sync : () => gitL.reload()} />
        {isGit ? <SmallBtn variant="primary" icon="refresh" label={syncing ? 'Sincronizando…' : 'Sincronizar / Pull'} busy={syncing} onPress={sync} /> : null}
      </Group>

      {p.instructions ? <Group title="Instruções do projeto"><Text selectable style={ops.pre}>{p.instructions}</Text></Group> : null}

      <Group title="Variáveis de ambiente">
        <View style={kitStyles.row}>
          <Badge kind="ok">AES-256-GCM</Badge>
          <Text style={[ops.muted, { flex: 1 }]}>{envKeys.length} vars</Text>
          <SmallBtn icon="lock-closed-outline" label="Gerenciar" onPress={() => { onClose(); onEdit(p, 'env'); }} />
        </View>
        {envKeys.length ? <EnvKeys keys={envKeys} /> : <Text style={ops.muted}>Nenhuma variável configurada.</Text>}
      </Group>

      <View style={kitStyles.wrap}>
        <SmallBtn icon="create-outline" label="Editar" onPress={() => { onClose(); onEdit(p); }} />
        <SmallBtn icon="pin-outline" sf="pin" label={p.pinned ? 'Desafixar' : 'Fixar'} onPress={() => onTogglePin(p)} />
        <SmallBtn icon={p.archived ? 'arrow-undo-outline' : 'archive-outline'} sf={p.archived ? 'arrow.uturn.backward' : 'archivebox'} label={p.archived ? 'Restaurar' : 'Arquivar'} onPress={() => onToggleArchive(p)} />
        <SmallBtn icon="trash-outline" variant="danger" label="Excluir" onPress={() => { onClose(); onDelete(p); }} />
      </View>
    </Sheet>
  );
}

function Kv({ k, v, onCopy }: { k: string; v: string; onCopy?: () => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  return (
    <View style={{ gap: 2 }}>
      <Text style={ops.muted}>{k}</Text>
      <View style={kitStyles.row}>
        <Text selectable style={{ color: t.text, fontFamily: mono, fontSize: 12.5, flex: 1 }}>{v}</Text>
        {onCopy ? (
          <Pressable hitSlop={8} onPress={onCopy} accessibilityLabel="Copiar">
            <NativeIcon sf="doc.on.doc" fallback="copy-outline" size={16} color={t.muted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function ProjectDeleteSheet({ project, onClose, onDeleted }: { project: any; onClose: () => void; onDeleted?: () => void }) {
  const t = useTheme();
  const toast = useToast();
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const workdir = projectWorkdirDisplay(project);
  const confirm = async () => {
    haptic('medium'); setBusy(true);
    try { await projectsApi.remove(project.id, project.canDeleteFiles === true && deleteFiles); toast('Projeto excluído'); onDeleted?.(); onClose(); }
    catch (e: any) { toast(e.message, 'err'); setBusy(false); }
  };
  return (
    <Sheet visible title="Excluir projeto" onClose={onClose}>
      <Text style={{ color: t.text, fontSize: 15, lineHeight: 21 }}>Excluir o projeto “{project.name}”? As {project.chatCount || 0} conversas vinculadas serão mantidas em Geral.</Text>
      {project.canDeleteFiles === true ? (
        <View style={[s.danger, { borderColor: t.danger + '66', backgroundColor: t.danger + '14' }]}>
          <View style={kitStyles.row}>
            <Switch value={deleteFiles} onValueChange={setDeleteFiles} />
            <Text style={{ color: t.text, flex: 1 }}>Também remover a pasta local do disco ({workdir})</Text>
          </View>
          {deleteFiles ? <Text style={{ color: t.danger, fontSize: 12.5 }}>Atenção: todos os arquivos locais desta pasta serão apagados permanentemente.</Text> : null}
        </View>
      ) : null}
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" disabled={busy} onPress={onClose} />
        <SmallBtn variant="danger" icon="trash" sf="trash" label="Excluir projeto" busy={busy} onPress={confirm} />
      </View>
    </Sheet>
  );
}

// Mover uma conversa para outro projeto (usado no Chat via import opcional).
export function MoveToProjectSheet({ projects = [], currentProjectId = '', onSelect, onClose }: { projects?: any[]; currentProjectId?: string; onSelect: (id: string, p: any) => void; onClose: () => void }) {
  const ops = useOpsStyles();
  const active = useMemo(() => (projects || []).filter((p) => !p.archived), [projects]);
  return (
    <Sheet visible title="Mover para projeto…" onClose={onClose}>
      <Text style={ops.muted}>Trocar de projeto inicia uma nova sessão CLI na pasta de destino, mantendo o histórico da conversa.</Text>
      {active.map((p) => {
        const isCur = p.id === currentProjectId;
        const repo = projectRepoFullName(p), branch = projectBranch(p);
        return <MenuRow key={p.id} label={p.name} sub={repo ? `${repo}${branch ? ' · ' + branch : ''}` : p.workdirRel || p.id} on={isCur} onPress={() => { haptic('select'); onClose(); if (!isCur) onSelect(p.id, p); }} />;
      })}
      <MenuRow icon="chatbubble-outline" label="Geral (sem projeto)" on={!currentProjectId} onPress={() => { haptic('select'); onClose(); if (currentProjectId) onSelect('', null); }} />
    </Sheet>
  );
}

// Contexto do projeto dentro de uma conversa.
export function ProjectContextSheet({ project, chat, onClose, onSwitchProject, onUnlink, onOpenEdit, onProjectUpdated }: {
  project: any; chat?: any; onClose: () => void; onSwitchProject?: () => void; onUnlink?: () => void; onOpenEdit?: (p: any, section?: string) => void; onProjectUpdated?: (r: any) => void;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const fullL = useLoad(() => projectsApi.get(project.id), [project.id]);
  const gitL = useLoad(() => projectsApi.gitStatus(project.id), [project.id]);
  const envL = useLoad(() => projectsApi.envs(project.id), [project.id]);
  const { syncing, err, autostash, setAutostash, sync } = useSync(project.id, () => { gitL.reload(); fullL.reload(); });
  const p = fullL.data || project;
  const workdir = projectWorkdirDisplay(p);
  const repoName = projectRepoFullName(p);
  const branch = gitL.data?.branch || projectBranch(p);
  const isGit = gitL.data?.isGit || Boolean(repoName);
  return (
    <Sheet visible title={p.name} onClose={onClose} full>
      <View style={kitStyles.row}>
        <ProjectTile project={p} size={42} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>{p.name}</Text>
          <Text style={ops.muted}>{p.description || 'Sem descrição.'}</Text>
        </View>
      </View>
      {workdir ? <Kv k="Pasta local" v={workdir} onCopy={() => copy(workdir, toast)} /> : null}
      {isGit ? (
        <Group title="Repositório & Workspace">
          <View style={kitStyles.wrap}>
            {repoName ? <Text style={{ color: t.text, fontWeight: '700' }}>{repoName}</Text> : null}
            {branch ? <Badge>{branch}</Badge> : null}
            {syncing ? <Badge kind="warn">Sincronizando…</Badge> : null}
            <GitStatusBadges status={gitL.data} error={gitL.error || err} />
          </View>
          {gitL.data?.lastCommit ? <Text style={ops.muted} numberOfLines={2}>{gitL.data.lastCommit.shortHash} · {gitL.data.lastCommit.message}</Text> : null}
          <ErrorLine error={err || gitL.error} onRetry={sync} />
          {(gitL.data?.dirty || autostash) ? (
            <View style={kitStyles.row}>
              <Switch value={autostash} onValueChange={setAutostash} />
              <Text style={[ops.muted, { flex: 1 }]}>Guardar alterações locais (autostash)</Text>
            </View>
          ) : null}
          <View style={kitStyles.row}>
            <Text style={[ops.muted, { flex: 1 }]}>{p.lastSyncedAt ? 'Última sync ' + ago(p.lastSyncedAt) : ''}</Text>
            <SmallBtn variant="primary" icon="refresh" label="Sincronizar / Pull" busy={syncing} onPress={async () => { const r = await sync(); if (r) onProjectUpdated?.(r); }} />
          </View>
        </Group>
      ) : null}
      <Group title="Instruções do projeto">
        {p.instructions ? <Text selectable style={ops.pre}>{p.instructions}</Text> : <Text style={ops.muted}>Nenhuma instrução definida para este projeto.</Text>}
        <SmallBtn icon="create-outline" label="Editar" onPress={() => { onClose(); onOpenEdit?.(p, 'instructions'); }} />
      </Group>
      <Group title="Variáveis de ambiente">
        <View style={kitStyles.row}>
          <Badge kind="ok">AES-256-GCM</Badge>
          <View style={{ flex: 1 }} />
          <SmallBtn icon="lock-closed-outline" label="Gerenciar" onPress={() => { onClose(); onOpenEdit?.(p, 'env'); }} />
        </View>
        <ErrorLine error={envL.error} onRetry={() => envL.reload()} />
        {envL.data?.items?.length ? envL.data.items.map((it: any) => (
          <View key={it.key} style={kitStyles.row}>
            <Text style={{ color: t.text, fontFamily: mono, fontSize: 12.5, flex: 1 }}>{it.key}</Text>
            <Text style={ops.muted}>{it.hint || '••••••••'}</Text>
          </View>
        )) : !envL.loading ? <Text style={ops.muted}>Nenhuma variável configurada.</Text> : null}
      </Group>
      <Group title="Opções">
        <MenuRow icon="swap-horizontal" label="Trocar projeto" onPress={() => { onClose(); onSwitchProject?.(); }} />
        {chat?.projectId ? <MenuRow icon="unlink-outline" label="Desvincular desta conversa" onPress={() => { onClose(); onUnlink?.(); }} /> : null}
        <MenuRow icon="open-outline" label="Abrir detalhes do projeto" onPress={() => { onClose(); navigateScreen('projects', { project: p.id }); }} />
      </Group>
    </Sheet>
  );
}

const s = StyleSheet.create({
  chip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9 },
  danger: { gap: 8, padding: 12, borderRadius: 14, borderWidth: 1 },
});
