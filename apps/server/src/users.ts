import type { Pool } from 'pg';
import type { UserProfile, UserStore } from './types.js';

export class InMemoryUserStore implements UserStore {
  private readonly profiles = new Map<string, UserProfile>();

  async get(userId: string): Promise<UserProfile | null> {
    const profile = this.profiles.get(userId);
    return profile ? { ...profile } : null;
  }

  async upsertDisplayName(userId: string, displayName: string): Promise<UserProfile> {
    const profile = { userId, displayName };
    this.profiles.set(userId, profile);
    return { ...profile };
  }
}

export class PostgresUserStore implements UserStore {
  constructor(private readonly pool: Pool) {}

  async get(userId: string): Promise<UserProfile | null> {
    const result = await this.pool.query<{ user_id: string; display_name: string }>(
      'SELECT user_id, display_name FROM users WHERE user_id = $1', [userId],
    );
    const row = result.rows[0];
    return row ? { userId: row.user_id, displayName: row.display_name } : null;
  }

  async upsertDisplayName(userId: string, displayName: string): Promise<UserProfile> {
    const result = await this.pool.query<{ user_id: string; display_name: string }>(
      'INSERT INTO users (user_id, display_name) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW() RETURNING user_id, display_name',
      [userId, displayName],
    );
    const row = result.rows[0];
    if (!row) throw new Error('Profile upsert returned no row');
    return { userId: row.user_id, displayName: row.display_name };
  }
}
