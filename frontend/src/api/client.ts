import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const BASE = import.meta.env.VITE_API_URL ?? '/api';
const TOKEN_KEY = 'odyssey.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
  /** machine-readable code the API attaches to some conflicts, e.g. FEEDBACK_PENDING */
  get code(): string | undefined {
    return (this.details as { code?: string } | undefined)?.code;
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: {
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new Event('odyssey:unauthorized'));
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`, data.details);
  }
  return data as T;
}

/** GET with caching. Pass null to skip the request. */
export function useGet<T>(path: string | null, opts: { refetchInterval?: number } = {}) {
  return useQuery<T, ApiError>({
    queryKey: ['api', path],
    queryFn: () => api<T>(path as string),
    enabled: path !== null,
    refetchInterval: opts.refetchInterval,
  });
}

/** Any successful write refreshes every cached read: simple and always consistent. */
export function useAct<TVars = void, TRes = unknown>(fn: (vars: TVars) => Promise<TRes>, onDone?: (res: TRes) => void) {
  const qc = useQueryClient();
  return useMutation<TRes, ApiError, TVars>({
    mutationFn: fn,
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ['api'] });
      onDone?.(res);
    },
  });
}

export interface ExtractedResume {
  name?: string;
  email?: string;
  phone?: string;
  linkedinUrl?: string;
  headline?: string;
  currentCtc?: string;
  expectedCtc?: string;
  noticePeriod?: string;
  currentLocation?: string;
}

async function readError(res: Response, token: string | null) {
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) window.dispatchEvent(new Event('odyssey:unauthorized'));
  throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`, data.details);
}

/** Upload a PDF or Word résumé. The API reads contact details out of it. */
export async function uploadResume(file: File): Promise<{ resumeFile: { id: string; fileName: string }; extracted: ExtractedResume }> {
  const body = new FormData();
  body.append('file', file);
  const token = tokenStore.get();
  const res = await fetch(`${BASE}/resumes`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  if (!res.ok) await readError(res, token);
  return res.json();
}

/** Attach a résumé to someone already in the pipeline and fill any empty details. */
export async function uploadApplicationResume(applicationId: string, file: File): Promise<{ resumeFileId: string; fileName: string; filled: string[] }> {
  const body = new FormData();
  body.append('file', file);
  const token = tokenStore.get();
  const res = await fetch(`${BASE}/applications/${applicationId}/resume`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  if (!res.ok) await readError(res, token);
  return res.json();
}

export async function fetchResume(id: string): Promise<{ blob: Blob; fileName: string; mime: string }> {
  const token = tokenStore.get();
  const res = await fetch(`${BASE}/resumes/${id}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) await readError(res, token);
  const mime = res.headers.get('Content-Type') || 'application/octet-stream';
  const match = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '');
  return { blob: await res.blob(), mime, fileName: match?.[1] || 'resume' };
}

export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
export const patch = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = <T = unknown>(path: string) => api<T>(path, { method: 'DELETE' });
