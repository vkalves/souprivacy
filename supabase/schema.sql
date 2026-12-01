-- ============================================================================
-- SouPrivacy Admin & Multi-tenant Sites — Supabase Schema
-- Execute este SQL no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tabela de perfis (vinculada ao auth.users do Google/Gmail)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  avatar_url text,
  role text not null default 'user' check (role in ('admin', 'user')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- 2. Tabela de Gateways de Pagamento (WiinPay)
create table if not exists public.gateways (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null default 'wiinpay' check (provider in ('wiinpay')),
  api_key text not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- 3. Tabela de Sites (modelos criados pelos usuários -> souprivacy.com/<slug>)
create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  slug text unique not null,
  config jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sites_slug on public.sites(slug);
create index if not exists idx_sites_user on public.sites(user_id);

-- 4. Tabela de Métricas / Eventos em Tempo Real
create table if not exists public.analytics_events (
  id bigserial primary key,
  site_id uuid references public.sites(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  event_type text not null check (event_type in ('pageview', 'click', 'pix_generated', 'pix_paid')),
  plan_key text,
  amount numeric(10,2),
  tx_id text,
  meta jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_user_created on public.analytics_events(user_id, created_at desc);
create index if not exists idx_analytics_site_created on public.analytics_events(site_id, created_at desc);
create index if not exists idx_analytics_tx on public.analytics_events(tx_id);

-- 5. Trigger automática ao criar conta via Google/Gmail
-- IMPORTANTE: Troque 'SEU_ADMIN@gmail.com' abaixo pelo seu Gmail de administrador!
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  admin_email text := 'SEU_ADMIN@gmail.com';
  is_super boolean;
begin
  is_super := lower(coalesce(new.email, '')) = lower(admin_email);
  insert into public.profiles (id, email, full_name, avatar_url, role, status)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url',
    case when is_super then 'admin' else 'user' end,
    case when is_super then 'approved' else 'pending' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 6. Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.gateways enable row level security;
alter table public.sites enable row level security;
alter table public.analytics_events enable row level security;

-- Profiles: usuário vê apenas o próprio perfil; admin gerencia via service_role (/api/admin)
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

-- Gateways: usuário gerencia apenas os próprios gateways
create policy "Users manage own gateways"
  on public.gateways for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Sites: usuário gerencia os próprios sites; leitura pública de sites publicados
create policy "Users manage own sites"
  on public.sites for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Public can read published sites"
  on public.sites for select
  using (is_published = true);

-- Analytics: usuário lê apenas suas próprias métricas; inserção feita pelo backend (/api/track, /api/pix, /api/webhook)
create policy "Users read own analytics"
  on public.analytics_events for select
  using (auth.uid() = user_id);

-- 7. Realtime para métricas ao vivo
alter publication supabase_realtime add table public.analytics_events;

-- 8. Storage Bucket para imagens (avatares, banners, mídias)
insert into storage.buckets (id, name, public)
values ('site-media', 'site-media', true)
on conflict (id) do nothing;

create policy "Public read site-media"
  on storage.objects for select
  using (bucket_id = 'site-media');

create policy "Authenticated upload site-media"
  on storage.objects for insert
  with check (bucket_id = 'site-media' and auth.role() = 'authenticated');

create policy "Authenticated update own site-media"
  on storage.objects for update
  using (bucket_id = 'site-media' and auth.uid() = owner);
