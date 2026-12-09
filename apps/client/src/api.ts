import type { GameConfig, Strategy } from '@pacto/core';

const TOKEN_KEY = 'pacto.token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const res = await fetch('/api' + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Erro ${res.status}`, res.status);
  return data as T;
}

export interface Me {
  id: string;
  username: string;
  isAdmin: boolean;
  sid: number;
  wealth: number;
  rank: number | null;
  seedLocked: boolean;
  allianceId: string | null;
  createdAt: number;
}

export interface AllianceFull {
  id: string;
  name: string;
  color: number;
  open: boolean;
  founderId: string;
  members: { id: string; name: string; wealth: number }[];
  requests: { id: string; name: string }[];
}

export const api = {
  register: (username: string, password: string) => call<{ token: string; player: Me }>('POST', '/auth/register', { username, password }),
  login: (username: string, password: string) => call<{ token: string; player: Me }>('POST', '/auth/login', { username, password }),
  logout: () => call('POST', '/auth/logout'),
  me: () => call<{ player: Me; strategy: Strategy }>('GET', '/me'),
  history: () => call<{ history: { t: number; wealth: number }[] }>('GET', '/me/history'),
  saveStrategy: (strategy: Strategy) => call<{ strategy: Strategy }>('PUT', '/strategy', { strategy }),
  rules: () => call<any>('GET', '/rules'),
  alliances: () => call<{ alliances: AllianceFull[] }>('GET', '/alliances'),
  createAlliance: (name: string, open: boolean) => call<{ id: string }>('POST', '/alliances', { name, open }),
  joinAlliance: (id: string) => call<{ result: 'joined' | 'requested' }>('POST', `/alliances/${id}/join`),
  allianceAction: (id: string, action: 'approve' | 'reject' | 'kick', playerId: string) => call('POST', `/alliances/${id}/${action}`, { playerId }),
  leaveAlliance: () => call('POST', '/alliances/leave'),
  adminConfig: () => call<{ config: GameConfig; defaults: GameConfig }>('GET', '/admin/config'),
  adminSaveConfig: (config: unknown) => call<{ config: GameConfig }>('PUT', '/admin/config', { config }),
  adminStats: () => call<any>('GET', '/admin/stats'),
  adminFlags: () => call<{ flags: any[] }>('GET', '/admin/flags'),
};
