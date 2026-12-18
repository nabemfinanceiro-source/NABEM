-- Conciliação bancária (extrato do banco × parcelas do Conta Azul).

-- Parcelas do Conta Azul, uma linha por parcela (com favorecido, datas e conta), vindas do extrator v3.
create table public.parcelas (
  id text primary key,
  ano int not null,
  venc date,
  pag date,
  valor numeric(14,2) not null,
  pago numeric(14,2) not null default 0,
  aberto numeric(14,2) not null default 0,
  nome text not null default '',
  doc text not null default '',
  conta text not null default '',
  descricao text not null default '',
  categoria text not null default '',
  centro text not null default '',
  status text not null default ''
);
create index parcelas_ano_idx on public.parcelas (ano);

-- Uma conciliação por mês e conta bancária.
create table public.conciliacoes (
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  banco text not null,
  arquivo text not null default '',
  periodo text not null default '',
  resumo jsonb not null default '{}',
  atualizado_em timestamptz not null default now(),
  por text,
  primary key (mes, banco)
);

-- Cada movimento do extrato com o resultado do cruzamento e a revisão feita pela equipe.
create table public.conciliacao_itens (
  chave text primary key,
  mes text not null,
  banco text not null,
  data date not null,
  historico text not null default '',
  nome text not null default '',
  doc text not null default '',
  valor numeric(14,2) not null,
  tipo text not null,
  grupo text not null default '',
  situacao text not null,
  parcela_id text,
  parcela text not null default '',
  parcela_valor numeric(14,2),
  parcela_data date,
  revisao text not null default '',
  obs text not null default '',
  ordem int not null default 0,
  foreign key (mes, banco) references public.conciliacoes (mes, banco) on delete cascade
);
create index conciliacao_itens_mes_idx on public.conciliacao_itens (mes, banco);

alter table public.parcelas enable row level security;
alter table public.conciliacoes enable row level security;
alter table public.conciliacao_itens enable row level security;
create policy "membros veem as parcelas" on public.parcelas for select to authenticated using ((select public.papel_atual()) is not null);
create policy "membros veem as conciliacoes" on public.conciliacoes for select to authenticated using ((select public.papel_atual()) is not null);
create policy "membros veem os itens" on public.conciliacao_itens for select to authenticated using ((select public.papel_atual()) is not null);

create function public.substituir_parcelas(p_anos int[], p_parcelas jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if public.papel_atual() is distinct from 'editor' then
    raise exception 'Somente editores podem carregar dados.' using errcode = '42501';
  end if;
  delete from public.parcelas where ano = any(p_anos);
  insert into public.parcelas (id, ano, venc, pag, valor, pago, aberto, nome, doc, conta, descricao, categoria, centro, status)
  select x.id, x.ano, x.venc, x.pag, x.valor, coalesce(x.pago,0), coalesce(x.aberto,0), coalesce(x.nome,''), coalesce(x.doc,''), coalesce(x.conta,''),
         coalesce(x.descricao,''), coalesce(x.categoria,''), coalesce(x.centro,''), coalesce(x.status,'')
  from jsonb_to_recordset(p_parcelas) as x(id text, ano int, venc date, pag date, valor numeric, pago numeric, aberto numeric, nome text, doc text,
       conta text, descricao text, categoria text, centro text, status text)
  where x.ano = any(p_anos)
  on conflict (id) do update set ano = excluded.ano, venc = excluded.venc, pag = excluded.pag, valor = excluded.valor, pago = excluded.pago,
    aberto = excluded.aberto, nome = excluded.nome, doc = excluded.doc, conta = excluded.conta, descricao = excluded.descricao,
    categoria = excluded.categoria, centro = excluded.centro, status = excluded.status;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Grava (ou refaz) a conciliação de um mês. Mantém a revisão e a observação de cada movimento que já existia.
create function public.salvar_conciliacao(p_mes text, p_banco text, p_arquivo text, p_periodo text, p_resumo jsonb, p_itens jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if public.papel_atual() is distinct from 'editor' then
    raise exception 'Somente editores podem salvar a conciliação.' using errcode = '42501';
  end if;
  insert into public.conciliacoes (mes, banco, arquivo, periodo, resumo, atualizado_em, por)
  values (p_mes, p_banco, coalesce(p_arquivo,''), coalesce(p_periodo,''), coalesce(p_resumo,'{}'), now(), auth.jwt() ->> 'email')
  on conflict (mes, banco) do update set arquivo = excluded.arquivo, periodo = excluded.periodo, resumo = excluded.resumo,
    atualizado_em = now(), por = excluded.por;
  delete from public.conciliacao_itens i where i.mes = p_mes and i.banco = p_banco
    and not exists (select 1 from jsonb_to_recordset(p_itens) as x(chave text) where x.chave = i.chave);
  insert into public.conciliacao_itens (chave, mes, banco, data, historico, nome, doc, valor, tipo, grupo, situacao, parcela_id, parcela, parcela_valor, parcela_data, ordem)
  select x.chave, p_mes, p_banco, x.data, coalesce(x.historico,''), coalesce(x.nome,''), coalesce(x.doc,''), x.valor, x.tipo, coalesce(x.grupo,''), x.situacao,
         x.parcela_id, coalesce(x.parcela,''), x.parcela_valor, x.parcela_data, coalesce(x.ordem,0)
  from jsonb_to_recordset(p_itens) as x(chave text, data date, historico text, nome text, doc text, valor numeric, tipo text, grupo text, situacao text,
       parcela_id text, parcela text, parcela_valor numeric, parcela_data date, ordem int)
  on conflict (chave) do update set data = excluded.data, historico = excluded.historico, nome = excluded.nome, doc = excluded.doc, valor = excluded.valor,
    tipo = excluded.tipo, grupo = excluded.grupo, situacao = excluded.situacao, parcela_id = excluded.parcela_id, parcela = excluded.parcela,
    parcela_valor = excluded.parcela_valor, parcela_data = excluded.parcela_data, ordem = excluded.ordem;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.revisar_item(p_chave text, p_revisao text, p_obs text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.papel_atual() is distinct from 'editor' then
    raise exception 'Somente editores podem revisar.' using errcode = '42501';
  end if;
  update public.conciliacao_itens set revisao = coalesce(p_revisao,''), obs = coalesce(p_obs,'') where chave = p_chave;
end $$;

revoke all on function public.substituir_parcelas(int[], jsonb) from public, anon;
revoke all on function public.salvar_conciliacao(text, text, text, text, jsonb, jsonb) from public, anon;
revoke all on function public.revisar_item(text, text, text) from public, anon;
grant execute on function public.substituir_parcelas(int[], jsonb) to authenticated;
grant execute on function public.salvar_conciliacao(text, text, text, text, jsonb, jsonb) to authenticated;
grant execute on function public.revisar_item(text, text, text) to authenticated;
