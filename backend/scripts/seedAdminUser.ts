import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

async function main() {
  const url = process.env.SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME || 'David Silva';
  const removeEmail = process.env.REMOVE_EMAIL;

  if (!email || !password) {
    throw new Error('Defina SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD ao executar este script.');
  }

  const { data: list } = await supabase.auth.admin.listUsers();
  const users = list?.users || [];

  if (removeEmail) {
    const oldUser = users.find((u) => u.email?.toLowerCase() === removeEmail.toLowerCase());
    if (oldUser) {
      await supabase.auth.admin.deleteUser(oldUser.id);
      console.log(`✓ Conta antiga removida: ${removeEmail}`);
    }
  }

  const existing = users.find((u) => u.email?.toLowerCase() === email.toLowerCase());

  let userId: string;
  if (existing) {
    const { error } = await supabase.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { name, role: 'ADMIN' },
    });
    if (error) throw new Error(`Erro ao atualizar usuário Auth: ${error.message}`);
    userId = existing.id;
    console.log(`✓ Usuário Admin atualizado no Supabase Auth: ${email} (${userId})`);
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
    console.log(`✓ Usuário Admin criado no Supabase Auth: ${email} (${userId})`);
  }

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
  console.log(`✓ Profile ADMIN verificado em public.profiles para ${email}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
