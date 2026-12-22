import { del, get, patch, post, put } from '@/lib/api';

const e = encodeURIComponent;
export const projectsApi = {
  list: () => get<any[]>('/bridge/projects'),
  get: (id: string) => get<any>('/bridge/projects/' + e(id)),
  add: (b: any) => post<any>('/bridge/projects', b),
  patch: (id: string, b: any) => patch<any>('/bridge/projects/' + e(id), b),
  remove: (id: string, deleteFiles?: boolean) => del('/bridge/projects/' + e(id) + (deleteFiles ? '?deleteFiles=1' : '')),
  gitStatus: (id: string) => get<any>('/bridge/projects/' + e(id) + '/git-status'),
  sync: (id: string, b?: any) => post<any>('/bridge/projects/' + e(id) + '/sync', b || {}),
  envs: (id: string) => get<any>('/bridge/projects/' + e(id) + '/env'),
  setEnv: (id: string, b: any) => put('/bridge/projects/' + e(id) + '/env', b),
  deleteEnv: (id: string, key: string) => del('/bridge/projects/' + e(id) + '/env/' + e(key)),
  githubRepos: (refresh = false) => get<any>('/bridge/projects/github/repos' + (refresh ? '?refresh=1' : '')),
  workspaceDirs: () => get<any>('/bridge/projects/workspace-dirs'),
  newChat: (b: any) => post<any>('/bridge/web', b),
  chats: () => get<any[]>('/bridge/chats'),
};
