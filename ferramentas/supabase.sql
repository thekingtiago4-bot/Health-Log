-- Health Log · Nuvem (Supabase). Rode UMA vez: Supabase > SQL Editor > New query > colar tudo > Run.
-- Nao tem senha nem chave aqui. Depois: Authentication > Providers > Email: DESLIGUE "Allow new users to sign up"
-- (so voce cria usuarios, em Authentication > Users > Add user, marcando "Auto Confirm User").

create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  email text, nome text,
  ativo boolean not null default true,
  admin boolean not null default false,
  criado timestamptz not null default now()
);
create table if not exists public.dados (
  tabela text not null, chave text not null, valor jsonb,
  atualizado bigint not null, por uuid default auth.uid(),
  primary key (tabela, chave)
);
alter table public.perfis enable row level security;
alter table public.dados enable row level security;

create or replace function public.sou_ativo() returns boolean language sql security definer stable set search_path = public as
$$ select exists (select 1 from public.perfis where id = auth.uid() and ativo) $$;
create or replace function public.sou_admin() returns boolean language sql security definer stable set search_path = public as
$$ select exists (select 1 from public.perfis where id = auth.uid() and ativo and admin) $$;

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated using (id = auth.uid() or public.sou_admin());
drop policy if exists perfis_mudar on public.perfis;
create policy perfis_mudar on public.perfis for update to authenticated using (public.sou_admin()) with check (public.sou_admin());
-- DADOS: so quem esta ATIVO le ou grava. Desligou o perfil = nao le mais nada, nem com o app copiado.
drop policy if exists dados_tudo on public.dados;
create policy dados_tudo on public.dados for all to authenticated using (public.sou_ativo()) with check (public.sou_ativo());

create or replace function public.novo_usuario() returns trigger language plpgsql security definer set search_path = public as
$$ begin insert into public.perfis (id, email) values (new.id, new.email) on conflict do nothing; return new; end $$;
drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users for each row execute function public.novo_usuario();
insert into public.perfis (id, email) select id, email from auth.users on conflict do nothing;

-- chave geral: desliga / liga todo mundo, menos os administradores
create or replace function public.desligar_todos() returns void language plpgsql security definer set search_path = public as
$$ begin if not public.sou_admin() then raise exception 'so administrador'; end if; update public.perfis set ativo = false where not admin; end $$;
create or replace function public.ligar_todos() returns void language plpgsql security definer set search_path = public as
$$ begin if not public.sou_admin() then raise exception 'so administrador'; end if; update public.perfis set ativo = true; end $$;
revoke all on function public.desligar_todos(), public.ligar_todos() from public, anon;
grant execute on function public.desligar_todos(), public.ligar_todos(), public.sou_ativo(), public.sou_admin() to authenticated;

-- SEU usuario como administrador (troque o e-mail e rode):
-- update public.perfis set admin = true where email = 'seu@email.com';
