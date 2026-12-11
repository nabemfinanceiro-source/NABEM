-- Já aplicada no projeto Supabase "nabem-financeiro".
alter table public.lancamentos add column mes smallint check (mes between 1 and 12);
create index lancamentos_ano_mes_idx on public.lancamentos (ano, mes);
-- substituir_anos passou a gravar também a coluna "mes" (mês de vencimento vindo do Conta Azul).
create or replace function public.substituir_anos(p_anos int[], p_linhas jsonb, p_origem text, p_avisos text[] default '{}')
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
  insert into public.lancamentos (ano, mes, centro, categoria, descricao, valor, aberto, vencido, baixado)
  select x.ano, x.mes, coalesce(x.centro,''), coalesce(x.categoria,''), coalesce(x.descricao,''), x.valor, coalesce(x.aberto,0), coalesce(x.vencido,0), coalesce(x.baixado,0)
  from jsonb_to_recordset(p_linhas) as x(ano int, mes smallint, centro text, categoria text, descricao text, valor numeric, aberto numeric, vencido numeric, baixado numeric);
  get diagnostics v_n = row_count;
  insert into public.cargas (origem, anos, n, avisos, por) values (p_origem, p_anos, v_n, coalesce(p_avisos,'{}'), auth.jwt() ->> 'email');
  return v_n;
end $$;
revoke all on function public.substituir_anos(int[], jsonb, text, text[]) from public, anon;
grant execute on function public.substituir_anos(int[], jsonb, text, text[]) to authenticated;
