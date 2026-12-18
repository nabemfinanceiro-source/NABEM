# NABEM Financeiro

Aplicativo web de receitas e despesas do NABEM, por centro de custo. Ele substitui as abas da planilha *RECEITAS E DESPESAS NABEM*:

| Tela | Aba da planilha |
|---|---|
| Painel | Painel Financeiro |
| Comparativo entre anos | Comparativo 2025 x 2026 |
| Relatório por centro | Relatório Centro de Custo (com Copiar para o Excel, CSV e Imprimir) |
| Relatório mensal | Novo: receitas, despesas e resultado por mês, e despesas por categoria mês a mês (expansível até cada descrição) |
| Lançamentos | Painel Financeiro (Calc) |
| Carregar dados | FONTE DE DADOS (Conta Azul automático ou envio da planilha) |

- **Site:** arquivos estáticos (`index.html`, `app.js`, `config.js`), publicados pelo GitHub Pages.
- **Dados:** Supabase, no projeto `nabem-financeiro` (região São Paulo). A estrutura do banco está em `supabase/migrations/`.
- **Segurança:** entra quem tiver login e estiver na tabela `membros`. Só o papel `editor` troca a base, pela função `substituir_anos`, que troca os anos enviados de uma vez e registra a carga em `cargas`. A chave em `config.js` é a chave publicável do Supabase, que pode ficar no código.

## Como colocar no ar (uma vez)

1. **GitHub Pages:** no repositório, abra *Settings → Pages → Build and deployment*, escolha *Deploy from a branch*, depois *main* e */ (root)*, e salve. O endereço será `https://nabemfinanceiro-source.github.io/NABEM/`.
2. **Supabase → Authentication → URL Configuration:** coloque o endereço acima em *Site URL* e em *Redirect URLs*, para o link do e-mail de confirmação voltar para o aplicativo.
3. **Primeiro acesso:** abra o site, digite o e-mail liberado e uma senha, clique em *Criar acesso* e confirme pelo e-mail. Depois disso é só entrar.
4. **Primeira carga:** em *Carregar dados*, traga os números do Conta Azul ou envie a planilha.

## Liberar pessoas

No Supabase, abra *SQL Editor* e rode:

```sql
insert into public.membros (email, papel) values ('pessoa@exemplo.com', 'leitor');   -- só consulta
insert into public.membros (email, papel) values ('pessoa2@exemplo.com', 'editor');  -- pode carregar dados
delete from public.membros where email = 'pessoa@exemplo.com';                       -- tirar o acesso
```

## Dados do Conta Azul

`extrator.js` (minificado em `extrator.min.js`) roda dentro do Conta Azul, já logado, pelo favorito *NABEM ← Conta Azul* da tela *Carregar dados*. Ele gera o relatório *Análise por centros de custo*, por vencimento, do ano atual e do anterior, e agrupa os lançamentos por centro, categoria, descrição e mês de vencimento. O botão *Enviar para o NABEM Financeiro* manda os dados direto para o aplicativo, que mostra a prévia. Se o navegador bloquear o envio, use *Copiar dados* e cole (Ctrl+V) em *Carregar dados*. A planilha não tem datas: lançamentos que vierem dela aparecem como "Sem mês" no relatório mensal.

Regras de natureza, iguais às da planilha: o centro *Banco e Aplicações* é aplicação financeira; os valores positivos de *Nota Fiscal Paulista* são receita de nota fiscal; os demais positivos são receita e os negativos, despesa.

## Conciliação bancária

Aba **Conciliação bancária**: envie o Excel do extrato do Itaú (*Extrato / Lançamentos*). O aplicativo cruza cada movimento com as parcelas do Conta Azul (valor + favorecido ou CPF/CNPJ + data ±10 dias), guarda o mês no Supabase (`conciliacoes`, `conciliacao_itens`) e permite revisar cada linha. As parcelas (`parcelas`) chegam pelo extrator v3 a cada carga do Conta Azul; nessa carga as conciliações dos últimos meses são cruzadas de novo, mantendo as revisões. **Baixar Excel** gera a planilha com filtro em todas as colunas (abas Resumo, Saídas, Entradas e Lotes no Conta Azul). Regras em `conciliacao.js`.
