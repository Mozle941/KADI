export interface AuthClient {
  getToken(): Promise<string | null>;
  signOut(): Promise<void>;
  onChange(callback: (token: string | null) => void): () => void;
}

export class DevTokenAuth implements AuthClient {
  private token: string | null = null;
  private readonly listeners = new Set<(token: string | null) => void>();

  async getToken(): Promise<string | null> {
    return this.token;
  }

  async signOut(): Promise<void> {
    this.setToken(null);
  }

  setToken(token: string | null): void {
    this.token = token?.trim() || null;
    for (const listener of this.listeners) listener(this.token);
  }

  onChange(callback: (token: string | null) => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
}

export function handleSocketAuthError(message: string, auth: AuthClient): boolean {
  if (!message.toUpperCase().includes('UNAUTHENTICATED')) return false;
  void auth.signOut();
  return true;
}
