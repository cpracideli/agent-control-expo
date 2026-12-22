// Endpoints da tela Variáveis / Deploy (Coolify) e Cofre dos Bots. Nunca registre valores em logs.
import { del, get, patch, post } from '@/lib/api';

export const coolifyApi = {
  envs: () => get<any[]>('/coolify/envs'),
  addEnv: (key: string, value: string) => post<any>('/coolify/envs', { key, value }),
  setEnv: (key: string, value: string) => patch<any>('/coolify/envs', { key, value }),
  deleteEnv: (uuid: string) => del('/coolify/envs/' + encodeURIComponent(uuid)),
  restart: () => post<any>('/coolify/restart'),
  deploy: () => post<any>('/coolify/deploy'),
};

export const vaultApi = {
  secrets: () => get<any[]>('/bridge/secrets'),
  addSecret: (b: any) => post<any>('/bridge/secrets', b),
  importCsv: (csv: string, scope: string) => post<any>('/bridge/secrets/import-csv', { csv, scope: scope || 'global' }),
  deleteSecret: (name: string) => del('/bridge/secrets/' + encodeURIComponent(name)),
  bots: () => get<any[]>('/bridge/bots'),
};

export const SECRET_RE = /TOKEN|KEY|SECRET|PASSWORD|PASS/i;
