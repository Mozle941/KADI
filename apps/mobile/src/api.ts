import type { AuthClient } from './auth';

export type MeResponse = {
  userId: string;
  displayName: string | null;
  balance: number;
  activeRoomCode: string | null;
};
export type ProfileResponse = { userId: string; displayName: string };
export type HttpErrorBody = { error: { code: string; message: string } };

export class ApiError extends Error {
  readonly code: string;
  readonly serverMessage: string;

  constructor(code: string, serverMessage: string) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.serverMessage = serverMessage;
  }
}

function isErrorBody(value: unknown): value is HttpErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = value.error;
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error &&
    typeof error.code === 'string' && typeof error.message === 'string';
}

export class StreetApi {
  constructor(
    private readonly baseUrl: string,
    private readonly auth: AuthClient,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  getMe(): Promise<MeResponse> {
    return this.request<MeResponse>('/me', 'GET');
  }

  patchDisplayName(displayName: string): Promise<ProfileResponse> {
    return this.request<ProfileResponse>('/me', 'PATCH', { displayName });
  }

  private async request<T>(path: string, method: 'GET' | 'PATCH', body?: object): Promise<T> {
    const token = await this.auth.getToken();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await this.fetcher(`${this.baseUrl.replace(/\/$/, '')}${path}`, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      if (response.status === 401) await this.auth.signOut();
      if (isErrorBody(payload)) throw new ApiError(payload.error.code, payload.error.message);
      throw new ApiError('UNSPECIFIED_RULE', 'request failed');
    }
    return payload as T;
  }
}
