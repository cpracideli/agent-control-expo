// Lógica de dados da tela Consumo (porte de agent-control-panel/src/pages/Usage.jsx).
import { Directory, File as FsFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { authHeaders, get, getBaseUrl, put } from '@/lib/api';
import { PROVIDER_NAMES } from '@/lib/chat/prov';

export const usageApi = {
  usage: (days?: number) => get<any>('/bridge/usage' + (days ? '?days=' + days : '')),
  providers: () => get<any>('/bridge/providers'),
  tasks: () => get<any[]>('/bridge/tasks'),
  saveSpending: (spending: { monthlyLimitUsd: number; taskAlertUsd: number; pauseRoutinesOnLimit: boolean }) => put('/bridge/settings', { spending }),
};

// Baixa o CSV de auditoria (com sessão) e abre o compartilhamento.
export async function exportAuditCsv(n = 1000) {
  const dir = new Directory(Paths.cache, 'usage');
  try { dir.create({ idempotent: true, intermediates: true }); } catch { /* já existe */ }
  const dest = new FsFile(dir, 'agent-control-audit.csv');
  try { if (dest.exists) dest.delete(); } catch { /* ignora */ }
  const file = await FsFile.downloadFileAsync(getBaseUrl() + '/api/bridge/audit/csv?n=' + n, dest, { headers: authHeaders(), idempotent: true });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Compartilhamento indisponível neste dispositivo');
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Auditoria (CSV)', UTI: 'public.comma-separated-values-text' });
}

export const band = (p: number) => (p < 60 ? 'ok' : p < 85 ? 'warn' : 'err');
export const level = (p: number) => (p >= 95 ? 'err' : p >= 80 ? 'warn' : 'ok');

const dec = (n: number, d = 1) => n.toFixed(d).replace(/\.0+$/, '').replace('.', ',');
export function compact(n: any) {
  const v = Number(n) || 0, a = Math.abs(v);
  if (a >= 1e9) return dec(v / 1e9) + ' bi';
  if (a >= 1e6) return dec(v / 1e6) + ' mi';
  if (a >= 1e3) return dec(v / 1e3, a >= 1e4 ? 0 : 1) + ' mil';
  return String(Math.round(v));
}
export const fmtDec = (n: any) => { const v = Number(n) || 0; return v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 100 ? 0 : 2 }); };
export function fmtBalance(amount: any, currency = 'USD') {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '—';
  const digits = n > 0 && n < 0.01 ? 4 : 2;
  const sym = currency === 'USD' ? '$' : currency === 'CNY' ? '¥' : currency + ' ';
  return sym + n.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const p2 = (n: number) => String(n).padStart(2, '0');
export const dm = (iso: string) => { const d = new Date(iso + 'T12:00:00'); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`; };
export const dayLabel = (iso: string) => { const d = new Date(iso + 'T12:00:00'); return `${WD[d.getDay()]}, ${dm(iso)}`; };
export const dayNum = (iso: string) => String(new Date(iso + 'T12:00:00').getDate());
export const when = (iso: string) => { const d = new Date(iso); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

export function resetsIn(iso?: string) {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return '';
  if (ms <= 0) return 'renovando agora';
  const mins = Math.max(1, Math.round(ms / 60000)), h = Math.floor(mins / 60), m = mins % 60;
  if (ms < 24 * 3600000) return 'renova em ' + (h ? `${h} h ${p2(m)} min` : `${m} min`);
  const d = new Date(iso);
  return `renova ${WD[d.getDay()]}, ${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

// Semanas ISO começando na segunda.
export function weekStart(date: string) {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

const providerAliases: Record<string, string> = { 'github-copilot': 'copilot' };
export const providerKey = (id: any) => providerAliases[String(id || '').trim().toLowerCase()] || String(id || '').trim().toLowerCase();
export const metricFields = ['tokens', 'runs', 'cost'];
export const CLAUDE_KIND_LABEL: Record<string, string> = { session: 'Sessão (5 h)', weekly: 'Semanal', weekly_opus: 'Semanal Opus', weekly_sonnet: 'Semanal Sonnet' };
export const PROVIDER_COLORS: Record<string, string> = { claude: '#d97757', antigravity: '#38bdf8', copilot: '#a78bfa', opencode: '#4ade80', deepseek: '#4D6BFE' };
const FALLBACK = ['#f472b6', '#fbbf24', '#2dd4bf', '#fb923c', '#818cf8', '#a3e635'];
export const colorFor = (key: string, i = 0) => PROVIDER_COLORS[key] || FALLBACK[i % FALLBACK.length];

export function providerEntries(collection: any): [string, any][] {
  if (Array.isArray(collection)) {
    return collection.flatMap((item) => { const id = item?.id || item?.providerId || item?.provider; return id ? [[id, item] as [string, any]] : []; });
  }
  return collection && typeof collection === 'object' ? Object.entries(collection) : [];
}
export function providerRecord(collection: any, id: any) {
  const key = providerKey(id);
  const match = providerEntries(collection).find(([entryId]) => providerKey(entryId) === key);
  return match?.[1] || null;
}

export type Metrics = { tokens?: number; runs?: number; cost?: number; msgs?: number; cacheRead?: number; totalTokens?: number; credits?: number };
export function usageMetrics(record: any): Metrics {
  const source = record?.metrics && typeof record.metrics === 'object' ? record.metrics : record;
  if (!source || typeof source !== 'object') return {};
  const telemetry = record?.telemetry || source?.telemetry;
  const result: Metrics = {};
  const numeric = (v: any) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
  for (const field of metricFields) {
    if (field === 'cost' && telemetry?.cost === false) continue;
    const v = source[field];
    if (numeric(v)) (result as any)[field] = Number(v);
  }
  if (numeric(source.msgs)) result.msgs = Number(source.msgs);
  if (numeric(source.cacheRead)) result.cacheRead = Number(source.cacheRead);
  if (numeric(source.totalTokens)) result.totalTokens = Number(source.totalTokens);
  if (numeric(source.credits) && (Number(source.credits) > 0 || telemetry?.credits === true)) result.credits = Number(source.credits);
  return result;
}
export function metricValue(m: Metrics, field: string): number | null {
  if (field === 'runs' && m.runs == null && m.msgs != null) return m.msgs;
  return (m as any)[field] ?? null;
}
const hasUsageHistory = (m: any) => ['tokens', 'runs', 'cost', 'msgs', 'credits', 'cacheRead'].some((k) => Number(m?.[k]) > 0) || Number(metricValue(m, 'runs')) > 0;

export type ProviderRow = { id: string; key: string; name: string; costSupported: boolean; total: Metrics; days: Metrics[] };

export function providerUsageRows(data: any, metadata: any): ProviderRow[] {
  const metaMap = new Map<string, any>();
  for (const p of Array.isArray(metadata) ? metadata : []) {
    if (!p?.id) continue;
    const key = providerKey(p.id);
    metaMap.set(key, { id: p.id, name: p.name || (PROVIDER_NAMES as any)[key] || p.id, installed: p.installed !== false });
  }
  const candidates = new Map<string, { id: string; record: any }>();
  for (const [key, meta] of metaMap) candidates.set(key, { id: meta.id, record: null });
  const addIds = (collection: any) => {
    for (const [id, record] of providerEntries(collection)) {
      const key = providerKey(id);
      if (!candidates.has(key)) candidates.set(key, { id, record });
    }
  };
  const days: any[] = Array.isArray(data?.days) ? data.days : [];
  addIds(data?.providers);
  for (const day of days) {
    addIds(day?.providers);
    for (const id of ['claude', 'antigravity', 'deepseek', 'copilot', 'opencode']) if (day?.[id]) addIds({ [id]: day[id] });
  }
  const rows: ProviderRow[] = [];
  for (const [key, cand] of candidates) {
    const meta = metaMap.get(key);
    const rawTotal = providerRecord(data?.providers, cand.id);
    const total = usageMetrics(rawTotal);
    const dayMetrics = days.map((day) => {
      const generic = providerRecord(day?.providers, cand.id);
      return usageMetrics(Object.keys(usageMetrics(generic)).length ? generic : day?.[key]);
    });
    const dayRecords = days.map((day) => providerRecord(day?.providers, cand.id));
    const telemetryAvailable = rawTotal?.telemetry?.available === true || dayRecords.some((r) => r?.telemetry?.available === true);
    const hasActivity = telemetryAvailable || hasUsageHistory(total) || dayMetrics.some(hasUsageHistory);
    const telemetryUnavailable = rawTotal?.telemetry?.available === false || dayRecords.some((r) => r?.telemetry?.available === false);
    if (!hasActivity && (meta?.installed === false || telemetryUnavailable)) continue;
    const name = meta?.name || rawTotal?.name || rawTotal?.displayName || cand.record?.name || cand.record?.displayName || (PROVIDER_NAMES as any)[key] || cand.id;
    const costSupported = rawTotal?.telemetry?.cost !== false && key !== 'copilot';
    rows.push({ id: cand.id, key, name, costSupported, total, days: dayMetrics });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

// Série do histórico: 14 dias ou 8 semanas.
export type Entry = { key: string; label: string; short: string; day?: any; values?: Record<string, Record<string, number | null>> };
export function buildSeries(d: any, range: 'day' | 'week', providers: ProviderRow[]): Entry[] {
  const days: any[] = Array.isArray(d?.days) ? d.days : [];
  if (range === 'day') {
    return days.slice(-14).map((day) => ({ key: day.date, label: dayLabel(day.date), short: dayNum(day.date), day }));
  }
  const weeks = new Map<string, { key: string; days: any[] }>();
  for (const day of days) {
    const key = weekStart(day.date);
    const w = weeks.get(key) || { key, days: [] };
    w.days.push(day); weeks.set(key, w);
  }
  const weekFields = ['tokens', 'runs', 'cost', 'msgs', 'cacheRead', 'credits'];
  return [...weeks.values()].slice(-8).map((week) => ({
    key: week.key, label: 'semana de ' + dm(week.key), short: dm(week.key), 
    values: Object.fromEntries(providers.map((p) => {
      const daily = week.days.map((day) => {
        const generic = providerRecord(day.providers, p.id);
        return usageMetrics(Object.keys(usageMetrics(generic)).length ? generic : day[providerKey(p.id)]);
      });
      const fields: Record<string, number | null> = {};
      for (const field of weekFields) {
        const vals = daily.map((e) => (field === 'runs' ? metricValue(e, 'runs') : (e as any)[field] ?? null));
        fields[field] = vals.some((v) => v != null) ? vals.reduce((s: number, v) => s + (v || 0), 0) : null;
      }
      return [providerKey(p.id), fields];
    })),
  }));
}
