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

export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
export const patch = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = <T = unknown>(path: string) => api<T>(path, { method: 'DELETE' });
