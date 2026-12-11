import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

async function main() {
  const url = process.env.SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const email = process.env.SEED_ADMIN_EMAIL || 'oficialactos@gmail.com';
  const password = process.env.SEED_ADMIN_PASSWORD || 'HelenBox@2026';
  const name = process.env.SEED_ADMIN_NAME || 'David Junior';

  const { data: list } = await supabase.auth.admin.listUsers();
  const existing = list?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());

  let userId: string;
  if (existing) {
    userId = existing.id;
    console.log(`Usuário ${email} já existe no Supabase Auth (${userId}).`);
  } else {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name, role: 'ADMIN' },
    });
    if (error || !data.user) {
      throw new Error(`Erro ao criar usuário Auth: ${error?.message}`);
    }
    userId = data.user.id;
    console.log(`Usuário Admin criado no Supabase Auth: ${email} (${userId})`);
  }

  // Garante profile ADMIN
  const { error: profError } = await supabase.from('profiles').upsert(
    {
      id: userId,
      name,
      email,
      role: 'ADMIN',
      active: true,
    },
    { onConflict: 'id' }
  );
  if (profError) {
    throw new Error(`Erro ao garantir profile: ${profError.message}`);
  }
  console.log(`Profile ADMIN verificado na tabela public.profiles para ${email}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
