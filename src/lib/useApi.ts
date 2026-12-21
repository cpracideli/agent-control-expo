import { useCallback, useEffect, useState } from 'react';
import { get } from './api';

// Carrega GET path; devolve { data, error, loading, refreshing, reload }.
export function useApi<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async (silent = false) => {
    if (!path) return;
    silent ? setRefreshing(true) : setLoading(true);
    try { setData(await get<T>(path)); setError(''); }
    catch (e: any) { setError(e.message || 'Erro'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [path]);
  useEffect(() => { load(); }, [load, ...deps]);
  return { data, error, loading, refreshing, reload: () => load(true), setData };
}
