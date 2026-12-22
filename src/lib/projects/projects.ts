export const PROJECT_COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a', '#8e8e93'];
export const PROJECT_EMOJIS = ['📁', '🚀', '⚡', '🛠️', '🧠', '📱', '🌐', '🔐', '📦', '🤖', '🎨', '📊'];

export const PROJ_COLLAPSED_KEY = 'acp_proj_collapsed';
export const PROJ_SECTION_COLLAPSED_KEY = '__section_projects__';

export function slugifyProject(raw: any = '') {
  const s = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return s;
}

export function projectRepoFullName(p: any) {
  return p?.repo?.fullName || p?.repoFullName || '';
}

export function projectBranch(p: any) {
  return p?.repo?.branch || p?.branch || '';
}

export function projectWorkdirDisplay(p: any) {
  if (!p) return '';
  return p.workdir || (p.workdirRel ? '/home/node/workspace/' + p.workdirRel : '');
}

/**
 * Parses .env text into { entries: [{ key, value }], invalid: [rawKey] }.
 * Supports comments (#), blank lines, optional `export ` prefix, and single/double quotes.
 */
export function parseDotEnvText(raw: any = '') {
  const entries: { key: string; value: string }[] = [];
  const invalid: string[] = [];
  const seen = new Map<string, string>();
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const stripped = trimmed.replace(/^export\s+/i, '');
    const eq = stripped.indexOf('=');
    if (eq <= 0) continue;
    const rawKey = stripped.slice(0, eq).trim();
    let val = stripped.slice(eq + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(rawKey)) {
      invalid.push(rawKey);
      continue;
    }
    if ((val.startsWith('"') && val.endsWith('"') && val.length >= 2) || (val.startsWith("'") && val.endsWith("'") && val.length >= 2)) {
      const quote = val[0];
      val = val.slice(1, -1);
      if (quote === '"') {
        val = val.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
    } else {
      const hashIdx = val.indexOf(' #');
      if (hashIdx >= 0) val = val.slice(0, hashIdx).trim();
    }
    const key = rawKey.toUpperCase();
    seen.set(key, val);
  }
  for (const [key, value] of seen.entries()) {
    entries.push({ key, value });
  }
  return { entries, invalid };
}

/**
 * Groups filtered chat rows into project sections + trailing General ("") group.
 * Active non-archived projects are shown even with 0 chats when not filtering by search/archived,
 * so users can start a chat directly from the project's `+` button.
 */
export function groupChatsByProject(chats: any[] = [], projects: any[] = [], { searching = false, showArchived = false } = {}) {
  const activeProjects = (projects || []).filter((p: any) => !p.archived);
  const byId = new Map<string, any>(activeProjects.map((p: any) => [p.id, p]));
  const buckets = new Map<string, any[]>();
  for (const p of activeProjects) buckets.set(p.id, []);
  const general: any[] = [];

  for (const c of chats || []) {
    const pid = c?.projectId || '';
    if (pid && byId.has(pid)) {
      buckets.get(pid)!.push(c);
    } else if (pid && c?.project) {
      // Archived or unknown project still referenced by a chat: keep it grouped under its summary if present
      if (!buckets.has(pid)) {
        buckets.set(pid, []);
        byId.set(pid, { ...c.project, archived: true });
      }
      buckets.get(pid)!.push(c);
    } else {
      general.push(c);
    }
  }

  const groups: any[] = [];
  for (const [pid, list] of buckets.entries()) {
    const p = byId.get(pid);
    if ((searching || showArchived || p.archived) && !list.length) continue;
    groups.push({ id: pid, project: p, chats: list });
  }

  if (general.length > 0 || (!searching && !showArchived)) {
    groups.push({ id: '__general__', project: null, chats: general });
  }

  return groups;
}

export function matchesProjectQuery(project: any, rawQuery: any) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;
  const fields = [
    project?.name,
    project?.id,
    project?.description,
    projectRepoFullName(project),
    projectBranch(project),
    project?.workdirRel,
    project?.workdir,
  ];
  return fields.some((v: any) => String(v || '').toLowerCase().includes(q));
}

/**
 * Returns active (non-archived) projects for the dedicated sidebar "Projetos" section,
 * with live conversation counts derived from the provided chat list.
 */
export function summarizeSidebarProjects(projects: any[] = [], chats: any[] = []) {
  const counts = new Map<string, number>();
  for (const c of chats || []) {
    const pid = c?.projectId || '';
    if (!pid) continue;
    counts.set(pid, (counts.get(pid) || 0) + 1);
  }
  return (projects || [])
    .filter((p: any) => p && !p.archived)
    .map((project: any) => ({
      project,
      chatCount: counts.get(project.id) ?? 0,
    }))
    .sort((a: any, b: any) => Number(Boolean(b.project.pinned)) - Number(Boolean(a.project.pinned)));
}

/**
 * Filters a list of conversations to a selected project id (or returns all when empty).
 */
export function filterChatsByProject(chats: any[] = [], projectId = '') {
  if (!projectId) return chats || [];
  return (chats || []).filter((c: any) => (c?.projectId || '') === projectId);
}
