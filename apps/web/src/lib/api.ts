/**
 * Client d'API : toutes les opérations du cahier des charges (§9.1) au même endroit.
 * Lors du passage à Supabase, seul ce fichier change (lectures PostgREST + Edge Functions).
 */
import type {
  AdminAuditDTO,
  AdminCompetitionDTO,
  AdminStatsDTO,
  AdminUserDTO,
  AuditDTO,
  AwardDTO,
  BracketDTO,
  CompetitionDetailDTO,
  CompetitionDTO,
  CompetitionSettings,
  CompetitionStatsDTO,
  DashboardDTO,
  Format,
  HomeDTO,
  LoginResponse,
  MatchDetailDTO,
  MatchDTO,
  NotificationDTO,
  ParticipantDTO,
  Plan,
  ResultInput,
  StandingsTableDTO,
  UserDTO,
  UserStatsDTO,
  Visibility,
} from '@efoot/engine';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

const TOKEN_KEY = 'efoot.token';
const listeners = new Set<() => void>();

export const tokenStore = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(t: string | null) {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* stockage indisponible */
    }
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/**
 * Adresse de l'API.
 * - Développement : vide → `/api/...` sur le serveur Vite (proxy vers l'API Node locale).
 * - Production : `https://<projet>.supabase.co/functions/v1` (Edge Function `api`).
 */
export const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(API_BASE + url, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) tokenStore.set(null);
    throw new ApiError(res.status, data.error ?? `Erreur ${res.status}`, data.code);
  }
  return data as T;
}

const get = <T>(url: string) => request<T>('GET', url);
const post = <T>(url: string, body: unknown = {}) => request<T>('POST', url, body);
const patch = <T>(url: string, body: unknown) => request<T>('PATCH', url, body);
const put = <T>(url: string, body: unknown) => request<T>('PUT', url, body);
const del = <T>(url: string) => request<T>('DELETE', url);

export type ArchiveDTO = CompetitionDTO & { awards: AwardDTO[] };
type TokenUser = { token: string; user: UserDTO };

export const Api = {
  // Connexion
  login: (phone: string, country: string, pseudo?: string) => post<LoginResponse>('/api/auth/login', { phone, country, pseudo }),
  me: () => get<UserDTO>('/api/me'),
  updateMe: (pseudo: string) => patch<UserDTO>('/api/me', { pseudo }),
  deleteMe: () => del<{ ok: true }>('/api/me'),
  setPin: (pin: string, currentPin?: string) => post<TokenUser>('/api/auth/pin', { pin, currentPin }),
  verifyPin: (pin: string) => post<TokenUser>('/api/auth/pin/verify', { pin }),
  lockPin: () => post<TokenUser>('/api/auth/pin/lock'),

  // Lectures
  home: () => get<HomeDTO>('/api/me/home'),
  myMatches: () => get<MatchDTO[]>('/api/me/matches'),
  myCompetitions: () => get<CompetitionDTO[]>('/api/competitions/mine'),
  archives: () => get<ArchiveDTO[]>('/api/archives'),
  dashboard: () => get<DashboardDTO>('/api/organizer/dashboard'),
  competition: (id: string) => get<CompetitionDetailDTO>(`/api/competitions/${id}`),
  matches: (id: string) => get<MatchDTO[]>(`/api/competitions/${id}/matches`),
  standings: (id: string) => get<{ tables: StandingsTableDTO[]; brackets: BracketDTO[] }>(`/api/competitions/${id}/standings`),
  competitionStats: (id: string) => get<CompetitionStatsDTO>(`/api/competitions/${id}/stats`),
  audit: (id: string) => get<AuditDTO[]>(`/api/competitions/${id}/audit`),
  match: (id: string) => get<MatchDetailDTO>(`/api/matches/${id}`),
  userStats: (id: string) => get<UserStatsDTO>(`/api/users/${id}/stats`),
  notifications: () => get<NotificationDTO[]>('/api/notifications'),
  readNotifications: () => post('/api/notifications/read'),

  // Organisateur
  createCompetition: (info: { name: string; format: Format; season?: string | null; visibility: Visibility; logoUrl?: string | null }) =>
    post<CompetitionDTO>('/api/competitions', info),
  updateCompetition: (
    id: string,
    patchBody: Partial<{ name: string; season: string | null; visibility: Visibility; format: Format; logoUrl: string | null; consent: boolean; settings: Partial<CompetitionSettings> }>,
  ) => patch<CompetitionDTO>(`/api/competitions/${id}`, patchBody),
  deleteCompetition: (id: string) => del(`/api/competitions/${id}`),
  setParticipants: (id: string, participants: { id?: string; displayName: string; phone?: string | null; seed?: number | null }[], country: string) =>
    put<ParticipantDTO[]>(`/api/competitions/${id}/participants`, { participants, country }),
  replaceParticipant: (id: string, pid: string, displayName: string, phone: string | null, country: string) =>
    patch(`/api/competitions/${id}/participants/${pid}`, { displayName, phone, country }),
  withdrawParticipant: (id: string, pid: string, force = false) => post<{ voided: boolean }>(`/api/competitions/${id}/participants/${pid}/withdraw`, { force }),
  generateDraw: (id: string, seed?: string) => post<Plan>(`/api/competitions/${id}/draw`, { seed }),
  publishDraw: (id: string) => post(`/api/competitions/${id}/publish`),
  closeCompetition: (id: string, force = false) => post(`/api/competitions/${id}/close`, { force }),
  duplicateCompetition: (id: string, season?: string | null) => post<CompetitionDTO>(`/api/competitions/${id}/duplicate`, { season }),
  addAdjustment: (id: string, participantId: string, points: number, reason: string) => post(`/api/competitions/${id}/adjustments`, { participantId, points, reason }),
  removeAdjustment: (id: string, aid: string) => del(`/api/competitions/${id}/adjustments/${aid}`),
  undoLast: (id: string, force = false) => post<{ matchId: string }>(`/api/competitions/${id}/undo`, { force }),

  enterResult: (matchId: string, input: ResultInput) => post(`/api/matches/${matchId}/result`, input),
  applyForfeit: (matchId: string, type: 'home' | 'away' | 'double', force = false) => post(`/api/matches/${matchId}/forfeit`, { type, force }),
  rescheduleMatch: (matchId: string, scheduledAt: string) => post<{ conflicts: string[] }>(`/api/matches/${matchId}/reschedule`, { scheduledAt }),
  suggestSlots: (matchId: string) => get<{ slots: string[] }>(`/api/matches/${matchId}/suggestions`),
  undoMatch: (matchId: string, force = false) => post(`/api/matches/${matchId}/undo`, { force }),
  upload: (dataUrl: string) => post<{ url: string }>('/api/uploads', { dataUrl }),

  // Push
  pushKey: () => get<{ publicKey: string | null }>('/api/push/key'),
  pushSubscribe: (sub: PushSubscriptionJSON) => post('/api/push/subscribe', sub),
  pushUnsubscribe: (endpoint: string) => post('/api/push/unsubscribe', { endpoint }),
};

const qs = (p: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== '') as [string, string][]).toString();

/** Back-office (administrateur déverrouillé par son code). */
export const AdminApi = {
  stats: () => get<AdminStatsDTO>('/api/admin/stats'),
  users: (q?: string, filter?: string, offset = 0) => get<AdminUserDTO[]>(`/api/admin/users?${qs({ q, filter, offset })}`),
  blockUser: (id: string, reason?: string) => post(`/api/admin/users/${id}/block`, { reason }),
  unblockUser: (id: string) => post(`/api/admin/users/${id}/unblock`),
  resetPin: (id: string) => post(`/api/admin/users/${id}/reset-pin`),
  setRole: (id: string, isAdmin: boolean) => post(`/api/admin/users/${id}/role`, { isAdmin }),
  competitions: (q?: string, filter?: string, offset = 0) => get<AdminCompetitionDTO[]>(`/api/admin/competitions?${qs({ q, filter, offset })}`),
  blockCompetition: (id: string, reason?: string) => post(`/api/admin/competitions/${id}/block`, { reason }),
  unblockCompetition: (id: string) => post(`/api/admin/competitions/${id}/unblock`),
  deleteCompetition: (id: string) => del(`/api/admin/competitions/${id}`),
  matches: (filter?: string, q?: string, offset = 0) => get<MatchDTO[]>(`/api/admin/matches?${qs({ filter, q, offset })}`),
  audit: (filter?: string, offset = 0) => get<AdminAuditDTO[]>(`/api/admin/audit?${qs({ filter, offset })}`),
};
