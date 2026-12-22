// Endpoints da tela Skills (espelham bridge.skills/addSkill/patchSkill/deleteSkill/importSkillsGithub de api.js).
import { del, get, patch, post } from '@/lib/api';

const enc = encodeURIComponent;

export const skillsApi = {
  list: () => get<any[]>('/bridge/skills'),
  add: (b: any) => post<any>('/bridge/skills', b),
  patch: (slug: string, b: any) => patch<any>('/bridge/skills/' + enc(slug), b),
  remove: (slug: string) => del<any>('/bridge/skills/' + enc(slug)),
  importGithub: (url: string) => post<any>('/bridge/skills/import-github', { url }),
  bots: () => get<any[]>('/bridge/bots'),
  newWeb: (b: any) => post<any>('/bridge/web', b),
};
