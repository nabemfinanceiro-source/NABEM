// NABEM Financeiro — conciliação bancária: lê o extrato do banco e cruza cada movimento com as parcelas do Conta Azul.
// Funciona no navegador (window.NABEMConc) e no Node (module.exports), para os testes.
(function (root) {
  'use strict';
  const SIT = {
    L: 'Lançado',
    V: 'Conferir: valor bate, nome diferente',
    P: 'Provável não lançado: valor diferente',
    Q: 'Não lançado: só existe o de meses anteriores',
    N: 'Não lançado',
    LOTE: 'Entrada em lote (conferir pelo total)',
    ALTO: 'Entrada alta sem lançamento',
  };
  const PENDENTES = [SIT.N, SIT.Q, SIT.P, SIT.ALTO];

  // ---------- texto ----------
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const digits = s => String(s ?? '').replace(/\D/g, '');
  const STOP = new Set(('DA DE DO DAS DOS E EM NA NO PARA COM POR LTDA EIRELI EPP ME SA S A CIA SOCIEDADE SIMPLES ' +
    'PIX ENVIADO ENVIADA RECEBIDO RECEBIDA TED DOC TEF SISPAG PAGAMENTO PAGAMENTOS PAGTO PAG DEB DEBITO AUTOR AUT DA BOLETO BOLETOS ' +
    'TAR TARIFA COD BARRAS INT CONTA CORRENTE TRANSF TRANSFERENCIA APLICACAO').split(' '));
  const COMUM = new Set(('SILVA SANTOS SOUZA SOUSA OLIVEIRA PEREIRA ALVES LIMA FERREIRA RODRIGUES GOMES COSTA RIBEIRO MARTINS CARVALHO ' +
    'ALMEIDA LOPES SOARES FERNANDES VIEIRA BARBOSA ROCHA DIAS NASCIMENTO ANDRADE MOREIRA NUNES MARQUES MACHADO MENDES FREITAS CARDOSO ' +
    'RAMOS GONCALVES SANTANA TEIXEIRA ARAUJO PINTO CORREIA ANTONIO JOSE MARIA JOAO ANA CARLOS PAULO LUIZ LUIS FRANCISCO MARCOS ' +
    'APARECIDA APARECIDO JUNIOR FILHO NETO NETTO SERVICOS COMERCIO BRASIL').split(' '));
  const toks = s => norm(s).split(' ').filter(t => t.length >= 3 && !STOP.has(t) && !/^\d{1,4}$/.test(t));
  const codes = s => norm(s).split(' ').filter(t => /^\d{5,}$/.test(t)).map(t => t.replace(/^0+/, ''));
  const near = (a, b) => {
    if (a === b) return true;
    if (a.length >= 4 && b.length >= 4 && Math.abs(a.length - b.length) <= 1 && (a.startsWith(b) || b.startsWith(a))) return true;
    if (a.length >= 7 && b.length >= 7 && a.slice(0, 5) === b.slice(0, 5)) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++e > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return e + (a.length - i) + (b.length - j) <= 1;
  };
  const w = t => COMUM.has(t) ? 0.3 : 1;
  const w2 = (a, b) => Math.min(w(a), w(b));
  // Semelhança entre o nome do extrato (A) e o nome no Conta Azul (B): peso dos nomes em comum sobre o peso do nome mais curto.
  function score(A, B) {
    if (!A.length || !B.length) return 0;
    let sh = 0, forte = false; const used = new Set();
    for (const a of A) {
      const k = B.findIndex((b, i) => !used.has(i) && near(a, b));
      if (k >= 0) { used.add(k); const x = w2(a, B[k]); sh += x; if (x === 1) forte = true; }
    }
    const tot = Math.min(A.reduce((s, t) => s + w(t), 0), B.reduce((s, t) => s + w(t), 0));
    // nomes só com palavras comuns (ex.: Paulo José dos Santos Gomes) valem quando batem por inteiro
    if (!forte) return (used.size >= 3 && used.size >= Math.min(A.length, B.length)) ? 1 : 0;
    return sh / tot;
  }
  function sameName(m, p) {
    if (m.doc.length >= 11 && p.docD.length >= 11 && m.doc === p.docD) return true;
    // códigos de cliente/instalação (SABESP 0303477857, ELEKTRO 00001301): se os dois lados têm código, eles decidem
    if (m.codes.length && p.codes.length) return m.codes.some(c => p.codes.some(d => d.includes(c) || c.includes(d)));
    if (score(m.tk, p.tkNome) >= 0.6) return true;
    // sem razão social (débito automático, conta de consumo): basta metade das palavras do histórico aparecer no nome ou na descrição da parcela
    const pal = m.tk.filter(t => !/^\d+$/.test(t));
    return !m.temNome && pal.length > 0 && pal.filter(t => p.tkTudo.some(b => near(t, b))).length >= Math.ceil(pal.length / 2);
  }

  // ---------- datas ----------
  const iso = d => d.toISOString().slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
  function dataBR(v) {
    if (v instanceof Date) return iso(new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())));
    if (typeof v === 'number') return iso(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5));
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v || '').trim());
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
  }
  const num = v => typeof v === 'number' ? v : (v == null || v === '') ? NaN : +String(v).replace(/\./g, '').replace(',', '.');

  // ---------- extrato ----------
  // Aceita o Excel "Extrato / Lançamentos" do Itaú (Data, Lançamento, Razão Social, CPF/CNPJ, Valor) e formatos parecidos de outros bancos.
  function lerExtrato(aoa, arquivo) {
    const info = {arquivo: arquivo || '', banco: '', agencia: '', conta: '', periodo: '', titular: ''};
    let h = -1, c = {};
    for (let i = 0; i < Math.min(aoa.length, 60); i++) {
      const r = (aoa[i] || []).map(x => norm(x));
      const lab = r[0], val = String((aoa[i] || [])[1] ?? '').trim();
      if (lab === 'AGENCIA') info.agencia = val; if (lab === 'CONTA') info.conta = val; if (lab === 'NOME') info.titular = val;
      if (lab === 'PERIODO') info.periodo = val;
      const f = re => r.findIndex(x => re.test(x));
      if (f(/^DATA( DO LANCAMENTO)?$/) >= 0 && f(/^VALOR/) >= 0) {
        h = i; c = {data: f(/^DATA/), hist: f(/^(LANCAMENTO|HISTORICO|DESCRICAO)/), nome: f(/^(RAZAO SOCIAL|NOME|FAVORECIDO)/), doc: f(/^(CPF|CNPJ)/), valor: f(/^VALOR/)};
        break;
      }
    }
    if (h < 0) throw new Error('não encontrei a linha de títulos (Data … Valor) no extrato');
    const txt = aoa.slice(0, h).flat().map(x => String(x ?? '')).join(' ');
    info.banco = /ita[uú]/i.test(txt + ' ' + (arquivo || '')) || info.agencia ? 'Itaú' : 'Banco';
    if (info.agencia || info.conta) info.banco += ` ag. ${info.agencia} c/c ${info.conta}`.replace(/\s+/g, ' ');
    const movs = [];
    for (const r of aoa.slice(h + 1)) {
      if (!r) continue;
      const d = dataBR(r[c.data]), v = num(r[c.valor]);
      const hist = String(r[c.hist] ?? '').replace(/\s+/g, ' ').trim();
      if (!d || !isFinite(v) || v === 0 || /^SALDO/i.test(norm(hist))) continue;
      const nome = c.nome >= 0 ? String(r[c.nome] ?? '').replace(/\s+/g, ' ').trim() : '';
      movs.push({data: d, hist, nome, doc: c.doc >= 0 ? digits(r[c.doc]) : '', valor: Math.round(v * 100) / 100});
    }
    if (!movs.length) throw new Error('o extrato não tem movimentos');
    const ds = movs.map(m => m.data).sort();
    if (!info.periodo) info.periodo = `${ds[0]} a ${ds[ds.length - 1]}`;
    // mês da conciliação = mês com mais movimentos
    const cnt = {}; for (const m of movs) { const k = m.data.slice(0, 7); cnt[k] = (cnt[k] || 0) + 1; }
    info.mes = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    return {info, movs};
  }

  // grupos das entradas (no Conta Azul as entradas costumam ser lançadas em lotes mensais)
  function grupo(m) {
    const t = norm(m.hist + ' ' + m.nome);
    if (m.valor < 0) {
      if (/\bAPLICACAO\b/.test(t)) return 'Aplicação';
      if (/\bTAR\b|TARIFA|CUSTAS|ITAU UNIBANCO/.test(t)) return 'Tarifa bancária';
      if (/\bPIX\b/.test(t)) return 'PIX enviado';
      if (/\bDA\b|DEB AUTOR|SABESP|ELEKTRO|ENEL|VIVO|NIO\b/.test(t)) return 'Débito automático / conta';
      return 'Pagamento';
    }
    if (/REDECARD|YAPAY|CIELO|STONE|GETNET|PAGSEGURO|SUMUP|MERCADO PAGO|VINDI/.test(t)) return 'Cartão / maquininha';
    if (/BOLETOS? RECEBIDOS?/.test(t)) return 'Boletos recebidos';
    if (/RESGATE|REND PAGO|RENDIMENTO/.test(t)) return 'Resgate / rendimento';
    if (/SECRETARIA DA FAZENDA|SEFAZ|NOTA FISCAL PAULISTA/.test(t)) return 'Nota Fiscal Paulista';
    if (/DEP DIN|DEPOSITO/.test(t)) return 'Depósito';
    return 'PIX / transferência recebida';
  }

  const isBanco = (conta, banco) => !conta || (/ita/i.test(banco) ? /ita[uú]/i.test(conta) : true);
  function prepParcelas(parcelas, banco) {
    const ok = banco ? parcelas.filter(p => isBanco(p.conta, banco)) : parcelas;
    const lista = ok.length ? ok : parcelas;
    return lista.map(p => ({...p, valor: +p.valor, ref: p.pag || p.venc, docD: digits(p.doc), tkNome: toks(p.nome), tkTudo: toks(p.nome + ' ' + p.descricao),
      codes: codes(p.nome + ' ' + p.descricao)}));
  }
  const rot = p => [p.nome, p.descricao].filter(Boolean).join(' — ') + (p.conta ? ` [${p.conta}]` : '');
  const cents = v => Math.round(Math.abs(v) * 100);
  const igual = (a, b) => Math.abs(cents(a) - cents(b)) <= 5; // tolera até 5 centavos (ex.: 348,71 × 348,72)

  // ---------- cruzamento ----------
  // Regras (cada parcela do Conta Azul é usada uma única vez):
  //  L  mesmo valor + mesmo nome (ou CPF/CNPJ), data até 10 dias de diferença  → Lançado
  //  L  mesmo valor + mesmo nome, parcela ainda em aberto com vencimento até 45 dias → Lançado (falta dar baixa)
  //  V  mesmo valor, data até 5 dias, nome diferente                            → Conferir
  //  P  mesmo nome, data até 10 dias, valor diferente                           → Provável não lançado
  //  Q  mesmo nome só em parcelas de 11 a 75 dias antes                         → Não lançado (recorrente)
  //  N  nada parecido                                                           → Não lançado
  // Entradas: só o L é procurado; o resto fica "em lote", e entradas altas (R$ 5.000 ou mais) sem lançamento são destacadas.
  function cruzar(extrato, parcelas, opt = {}) {
    const {info} = extrato, banco = info.banco;
    // a parcela pode ter sido lançada no Conta Azul em outra conta (Banco do Brasil, Caixa…): procura em todas
    const P = prepParcelas(parcelas, ''), usada = new Set();
    const seen = {};
    const movs = extrato.movs.map((m, i) => {
      const base = [info.mes, m.data, cents(m.valor) * Math.sign(m.valor), norm(m.nome || m.hist)].join('|');
      seen[base] = (seen[base] || 0) + 1;
      return {...m, ordem: i, chave: base + '|' + seen[base], tipo: m.valor < 0 ? 'Saída' : 'Entrada', grupo: grupo(m),
        tk: toks(m.nome || m.hist), codes: codes(m.nome ? '' : m.hist), temNome: !!m.nome, doc: m.doc || ''};
    });
    const sinal = m => p => Math.sign(p.valor) === Math.sign(m.valor) && p.ref;
    const marca = (m, s, p) => { m.sit = s; if (p) { m.p = p; if (s === SIT.L || s === SIT.V) usada.add(p.id); } };
    const pass = (filtro, fn) => {
      for (const m of movs) {
        if (m.sit || !filtro(m)) continue;
        const cands = P.filter(p => !usada.has(p.id) && sinal(m)(p) && fn(m, p)).sort((a, b) => Math.abs(days(a.ref, m.data)) - Math.abs(days(b.ref, m.data)));
        if (cands.length) marca(m, fn.sit, cands[0]);
      }
    };
    const f = (sit, fn) => Object.assign(fn, {sit});
    const todos = () => true, saidas = m => m.valor < 0;
    pass(todos, f(SIT.L, (m, p) => igual(p.valor, m.valor) && Math.abs(days(p.ref, m.data)) <= 10 && sameName(m, p)));
    pass(todos, f(SIT.L, (m, p) => !p.pag && igual(p.valor, m.valor) && Math.abs(days(p.venc, m.data)) <= 45 && sameName(m, p)));
    pass(saidas, f(SIT.V, (m, p) => igual(p.valor, m.valor) && Math.abs(days(p.ref, m.data)) <= 5));
    pass(saidas, f(SIT.P, (m, p) => Math.abs(days(p.ref, m.data)) <= 10 && sameName(m, p)));
    pass(saidas, f(SIT.Q, (m, p) => { const d = days(p.ref, m.data); return d < -10 && d >= -75 && sameName(m, p); }));
    const alto = opt.alto ?? 5000;
    for (const m of movs) {
      if (m.sit) continue;
      if (m.valor < 0) m.sit = SIT.N;
      else m.sit = (m.valor >= alto && !/Cartão|Resgate|Boletos/.test(m.grupo)) ? SIT.ALTO : SIT.LOTE;
    }
    const itens = movs.map(m => ({chave: m.chave, ordem: m.ordem, data: m.data, historico: m.hist, nome: m.nome, doc: m.doc, valor: m.valor, tipo: m.tipo,
      grupo: m.grupo, situacao: m.sit, parcela_id: m.p ? m.p.id : null, parcela: m.p ? rot(m.p) : '', parcela_valor: m.p ? m.p.valor : null,
      parcela_data: m.p ? m.p.ref : null}));
    return {info, itens, resumo: resumir(itens, parcelas, info)};
  }

  function resumir(itens, parcelas, info) {
    const by = {};
    for (const i of itens) { const k = i.tipo + '|' + i.situacao; const a = by[k] || (by[k] = {tipo: i.tipo, situacao: i.situacao, n: 0, v: 0}); a.n++; a.v += i.valor; }
    const grupos = {};
    for (const i of itens.filter(i => i.tipo === 'Entrada')) { const a = grupos[i.grupo] || (grupos[i.grupo] = {grupo: i.grupo, n: 0, v: 0}); a.n++; a.v += i.valor; }
    // lotes de receita lançados no Conta Azul no mesmo mês e conta
    const lotes = {};
    for (const p of prepParcelas(parcelas, info.banco)) {
      if (!(+p.valor > 0) || String(p.venc || '').slice(0, 7) !== info.mes) continue;
      const k = p.categoria || p.descricao || '(sem categoria)'; const a = lotes[k] || (lotes[k] = {categoria: k, n: 0, v: 0}); a.n++; a.v += +p.valor;
    }
    const r2 = a => a.map(x => ({...x, v: Math.round(x.v * 100) / 100}));
    return {situacoes: r2(Object.values(by)), grupos: r2(Object.values(grupos)).sort((a, b) => b.v - a.v),
      lotes: r2(Object.values(lotes)).sort((a, b) => b.v - a.v), n: itens.length};
  }

  // Refaz o cruzamento de movimentos já salvos (ex.: depois de uma nova carga do Conta Azul)
  function recruzar(itensSalvos, info, parcelas) {
    const movs = [...itensSalvos].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map(i => ({data: String(i.data).slice(0, 10), hist: i.historico, nome: i.nome, doc: i.doc, valor: +i.valor}));
    return cruzar({info, movs}, parcelas);
  }

  const api = {SIT, PENDENTES, lerExtrato, cruzar, recruzar, norm, toks, score, near, grupo};
  if (typeof module === 'object' && module.exports) module.exports = api; else root.NABEMConc = api;
})(typeof window !== 'undefined' ? window : globalThis);
