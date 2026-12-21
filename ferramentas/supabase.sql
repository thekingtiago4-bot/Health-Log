-- Health Log · Nuvem ONLINE (Supabase). Rode UMA vez: Supabase > SQL Editor > New query > colar tudo > Run.
-- SEM login e SEM senha: quem tem o CODIGO DE ACESSO (gerado no app, longo e aleatorio) entra; sem o codigo ninguem le nem grava.
-- O app manda so o "carimbo" (SHA-256) do codigo; o codigo em si nao fica no servidor. As tabelas ficam fechadas (RLS ligado, sem
-- nenhuma regra) e o acesso e feito SO pelas funcoes abaixo, que exigem o carimbo.

create sequence if not exists public.nv_seq;
create table if not exists public.nv_dados (
  sala text not null, tabela text not null, chave text not null,
  valor jsonb, apagado boolean not null default false,
  atualizado bigint not null default 0, rev bigint not null,
  primary key (sala, tabela, chave)
);
create index if not exists nv_dados_rev on public.nv_dados (sala, rev);
-- historico: o que foi SOBRESCRITO (operacoes e cadastros) fica guardado por 30 dias, para nunca perder dado
create table if not exists public.nv_hist (
  id bigserial primary key, sala text not null, tabela text not null, chave text not null,
  valor jsonb, quando timestamptz not null default now()
);
create index if not exists nv_hist_chave on public.nv_hist (sala, tabela, chave, quando desc);

alter table public.nv_dados enable row level security;
alter table public.nv_hist enable row level security;
revoke all on public.nv_dados, public.nv_hist from anon, authenticated;
revoke all on sequence public.nv_seq from anon, authenticated;

create or replace function public.nv_guardar_hist() returns trigger language plpgsql security definer set search_path = public as
$$ begin
  if old.tabela in ('ops', 'meta') and old.valor is not null and old.valor is distinct from new.valor then
    insert into public.nv_hist (sala, tabela, chave, valor) values (old.sala, old.tabela, old.chave, old.valor);
  end if;
  return new;
end $$;
drop trigger if exists nv_antes_atualizar on public.nv_dados;
create trigger nv_antes_atualizar before update on public.nv_dados for each row execute function public.nv_guardar_hist();

-- enviar linhas: [{"t":tabela,"c":chave,"v":valor,"d":apagado,"a":relogio_do_aparelho}]. Trava por sala: a ordem de "rev" e a ordem de gravacao.
-- Tabela "live" (a operacao aberta, item a item): vale sempre a ultima que chegou. As outras: vale o relogio mais novo.
create or replace function public.nv_enviar(p_sala text, p_linhas jsonb) returns bigint language plpgsql security definer set search_path = public as
$$ declare r bigint;
begin
  if p_sala is null or p_sala !~ '^[0-9a-f]{64}$' then raise exception 'codigo invalido'; end if;
  perform pg_advisory_xact_lock(hashtext(p_sala));
  insert into public.nv_dados (sala, tabela, chave, valor, apagado, atualizado, rev)
  select p_sala, x->>'t', x->>'c', case when coalesce((x->>'d')::boolean, false) then null else x->'v' end,
         coalesce((x->>'d')::boolean, false), coalesce((x->>'a')::bigint, 0), nextval('public.nv_seq')
  from jsonb_array_elements(p_linhas) x
  on conflict (sala, tabela, chave) do update
    set valor = excluded.valor, apagado = excluded.apagado, atualizado = excluded.atualizado, rev = excluded.rev
    where public.nv_dados.tabela in ('live', 'cur') or excluded.atualizado >= public.nv_dados.atualizado;
  if random() < 0.02 then
    delete from public.nv_hist where quando < now() - interval '30 days';
    -- itens "live" de operacoes ja encerradas (nao e a aberta agora) e parados ha mais de 7 dias
    delete from public.nv_dados d where d.sala = p_sala and d.tabela = 'live' and d.atualizado < (extract(epoch from now()) * 1000 - 7 * 86400000)
      and left(d.chave, position('~' in d.chave) - 1) <> coalesce((select c.valor->>'op' from public.nv_dados c where c.sala = p_sala and c.tabela = 'cur' and c.chave = 'ativa'), '');
  end if;
  select coalesce(max(rev), 0) into r from public.nv_dados where sala = p_sala;
  return r;
end $$;

-- receber o que mudou depois de p_desde (em ordem), no maximo p_limite linhas; filtros opcionais por tabela e por inicio da chave
create or replace function public.nv_receber(p_sala text, p_desde bigint, p_limite int default 60, p_tabela text default null, p_prefixo text default null)
returns table (tabela text, chave text, valor jsonb, apagado boolean, atualizado bigint, rev bigint) language plpgsql security definer stable set search_path = public as
$$ begin
  if p_sala is null or p_sala !~ '^[0-9a-f]{64}$' then raise exception 'codigo invalido'; end if;
  return query select d.tabela, d.chave, d.valor, d.apagado, d.atualizado, d.rev from public.nv_dados d
    where d.sala = p_sala and d.rev > p_desde and (p_tabela is null or d.tabela = p_tabela)
      and (p_prefixo is null or left(d.chave, length(p_prefixo)) = p_prefixo)
    order by d.rev limit least(greatest(p_limite, 1), 2000);
end $$;

-- botao de panico: apaga TUDO do codigo (use se o codigo vazar; depois gere um codigo novo no app)
create or replace function public.nv_apagar_tudo(p_sala text) returns void language plpgsql security definer set search_path = public as
$$ begin
  if p_sala is null or p_sala !~ '^[0-9a-f]{64}$' then raise exception 'codigo invalido'; end if;
  delete from public.nv_dados where sala = p_sala; delete from public.nv_hist where sala = p_sala;
end $$;

revoke all on function public.nv_enviar(text, jsonb), public.nv_receber(text, bigint, int, text, text), public.nv_apagar_tudo(text) from public;
grant execute on function public.nv_enviar(text, jsonb), public.nv_receber(text, bigint, int, text, text), public.nv_apagar_tudo(text) to anon, authenticated;

-- Se voce usou a versao antiga (com login), pode apagar o que sobrou: drop table if exists public.dados, public.perfis cascade;
