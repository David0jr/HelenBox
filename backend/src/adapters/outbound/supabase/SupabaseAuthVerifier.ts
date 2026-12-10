import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthActor } from '../../../domain/entities/index.js';
import type { IAuthVerifier } from '../../../domain/ports/out/repositories.js';

export class SupabaseAuthVerifier implements IAuthVerifier {
  constructor(private readonly db: SupabaseClient) {}

  async verifyBearerToken(token: string): Promise<AuthActor | null> {
    const { data, error } = await this.db.auth.getUser(token);
    if (error || !data?.user) return null;

    const user = data.user;
    const { data: profile } = await this.db
      .from('profiles')
      .select('id, name, email, role, active')
      .eq('id', user.id)
      .maybeSingle();

    if (profile && profile.active === false) return null;

    return {
      id: user.id,
      email: profile?.email || user.email || '',
      name: profile?.name || (user.user_metadata?.name as string) || 'Operador',
      role: profile?.role === 'ADMIN' ? 'ADMIN' : 'OPERATOR',
    };
  }
}
