-- Já aplicada no projeto Supabase "nabem-financeiro" (dztfdqwjxecwpliiofea).
-- Mantida aqui como registro da estrutura do banco.
create table public.membros (
  email text primary key,
  papel text not null check (papel in ('leitor','editor')),
  criado_em timestamptz not null default now()
);

create table public.lancamentos (
  id bigint generated always as identity primary key,
  ano int not null,
  centro text not null,
  categoria text not null default '',
  descricao text not null default '',
  valor numeric(14,2) not null,
  aberto numeric(14,2) not null default 0,
  vencido numeric(14,2) not null default 0,
  baixado numeric(14,2) not null default 0
);
create index lancamentos_ano_idx on public.lancamentos (ano);

create table public.cargas (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  origem text not null,
  anos int[] not null,
  n int not null,
  avisos text[] not null default '{}',
  por text
);

create function public.papel_atual() returns text
language sql stable security definer set search_path = ''
as $$ select m.papel from public.membros m where lower(m.email) = lower(auth.jwt() ->> 'email') $$;

alter table public.membros enable row level security;
alter table public.lancamentos enable row level security;
alter table public.cargas enable row level security;

create policy "membros veem a base" on public.lancamentos for select to authenticated using ((select public.papel_atual()) is not null);
create policy "membros veem as cargas" on public.cargas for select to authenticated using ((select public.papel_atual()) is not null);
create policy "cada um ve o proprio cadastro; editor ve todos" on public.membros for select to authenticated
  using (lower(email) = lower(auth.jwt() ->> 'email') or (select public.papel_atual()) = 'editor');

create function public.substituir_anos(p_anos int[], p_linhas jsonb, p_origem text, p_avisos text[] default '{}')
returns int
language plpgsql security definer set search_path = ''
as $$
declare v_n int;
begin
  if public.papel_atual() is distinct from 'editor' then
    raise exception 'Somente editores podem carregar dados.' using errcode = '42501';
  end if;
  if p_anos is null or cardinality(p_anos) = 0 then
    raise exception 'Nenhum ano informado.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_linhas) as x(ano int) where x.ano is null or not (x.ano = any(p_anos))) then
    raise exception 'Há linhas com ano fora da lista enviada.';
  end if;
  delete from public.lancamentos where ano = any(p_anos);
  insert into public.lancamentos (ano, centro, categoria, descricao, valor, aberto, vencido, baixado)
  select x.ano, coalesce(x.centro,''), coalesce(x.categoria,''), coalesce(x.descricao,''), x.valor, coalesce(x.aberto,0), coalesce(x.vencido,0), coalesce(x.baixado,0)
  from jsonb_to_recordset(p_linhas) as x(ano int, centro text, categoria text, descricao text, valor numeric, aberto numeric, vencido numeric, baixado numeric);
  get diagnostics v_n = row_count;
  insert into public.cargas (origem, anos, n, avisos, por) values (p_origem, p_anos, v_n, coalesce(p_avisos,'{}'), auth.jwt() ->> 'email');
  return v_n;
end $$;

revoke all on function public.papel_atual() from public, anon;
revoke all on function public.substituir_anos(int[], jsonb, text, text[]) from public, anon;
grant execute on function public.papel_atual() to authenticated;
grant execute on function public.substituir_anos(int[], jsonb, text, text[]) to authenticated;

insert into public.membros (email, papel) values ('nabemfinanceiro@gmail.com', 'editor');
