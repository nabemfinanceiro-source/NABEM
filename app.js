{
// ---------- utilidades ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BRL = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const BRL0 = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL', maximumFractionDigits:0});
const N2 = new Intl.NumberFormat('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
const INT = new Intl.NumberFormat('pt-BR');
const PCT = new Intl.NumberFormat('pt-BR', {style:'percent', minimumFractionDigits:1, maximumFractionDigits:1});
const money = v => BRL.format(v || 0).replace(/ /g, ' ');
const money0 = v => BRL0.format(v || 0).replace(/ /g, ' ');
const compact = v => { const a = Math.abs(v); const s = v < 0 ? '−' : '';
  if (a >= 1e6) return s + 'R$ ' + (a/1e6).toLocaleString('pt-BR', {maximumFractionDigits:2}) + ' mi';
  if (a >= 1e3) return s + 'R$ ' + Math.round(a/1e3).toLocaleString('pt-BR') + ' mil';
  return s + money0(a); };
const pct = v => (v === null || v === undefined || !isFinite(v)) ? '—' : PCT.format(v);
const cls = v => v < 0 ? 'neg' : '';
const sum = (rs, f) => rs.reduce((s, r) => s + (r[f] || 0), 0);
const coll = new Intl.Collator('pt-BR', {sensitivity:'base'});
const TODOS = '(Todos os centros)';
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const natOf = (cc, v) => cc === 'Banco e Aplicações' ? 'Aplicação financeira'
  : (cc === 'Nota Fiscal Paulista' && v > 0) ? 'Receita Nota Fiscal' : v >= 0 ? 'Receita' : 'Despesa';
const varp = (a, b) => a ? (b - a) / Math.abs(a) : null;
const dateBR = iso => { try { return new Date(iso).toLocaleString('pt-BR', {dateStyle:'short', timeStyle:'short'}); } catch { return ''; } };
const numCSV = v => String(Math.round((v || 0) * 100) / 100).replace('.', ',');
const cellCSV = s => /[";\n]/.test(String(s)) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s);

// ---------- estado ----------
let BASE = {meta: {}, rows: []};
let R = [];
const sb = supabase.createClient(window.NABEM_CONFIG.supabaseUrl, window.NABEM_CONFIG.supabaseKey);
let shared = false, history = [], me = {email: '', papel: null};
const st = {lSort: {k: 'v', d: 1}, lPage: 0, cSort: {k: 'rb', d: -1}, open: new Set(), mOpen: new Set(), pending: null};

function setBase(b) {
  BASE = b;
  const sp = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  R = b.rows.map(x => ({y: x[0], cc: sp(x[1]), cat: sp(x[2]), d: x[3], v: x[4], a: x[5], ve: x[6], b: x[7], m: x[8] || null, n: natOf(sp(x[1]), x[4])}));
  fillSelects(); renderStatus(); render();
}
const years = () => [...new Set(R.map(r => r.y))].sort((a, b) => b - a);
const centers = () => [...new Set(R.map(r => r.cc))].sort(coll.compare);
const pick = (y, cc) => R.filter(r => (y == null || r.y === y) && (cc == null || cc === TODOS || r.cc === cc));

function opts(sel, list, keep, first) {
  const cur = keep ?? sel.value;
  sel.innerHTML = (first ? [first] : []).concat(list).map(v => `<option>${esc(v)}</option>`).join('');
  if ([...sel.options].some(o => o.value === String(cur))) sel.value = String(cur);
}
function fillSelects() {
  const ys = years(), cs = centers();
  opts($('p-ano'), ys); opts($('r-ano'), ys); opts($('m-ano'), ys); opts($('l-ano'), ys, null, 'Todos');
  opts($('c-b'), ys); opts($('c-a'), ys, $('c-a').value || ys[1] || ys[0]);
  opts($('p-cc'), cs, null, TODOS); opts($('r-cc'), cs, null, TODOS); opts($('m-cc'), cs, null, TODOS); opts($('l-cc'), cs, null, 'Todos');
  opts($('l-nat'), ['Receita', 'Despesa', 'Receita Nota Fiscal', 'Aplicação financeira'], null, 'Todas');
}
function renderStatus() {
  const m = BASE.meta || {};
  $('status').innerHTML = `<span class="dot"></span><span>Base: <b>${INT.format(R.length)}</b> lançamentos · ${esc(years().slice().reverse().join(' e ')) || 'vazia'}</span>`
    + (m.carregadoEm ? `<span>Atualizada em ${esc(dateBR(m.carregadoEm))}</span>` : '')
    + `<span>${esc(me.email)}${me.papel ? ' · ' + esc(me.papel) : ''}</span><button type="button" class="out" id="sair">Sair</button>`;
}

// ---------- totais padrão ----------
function totals(rs) {
  const by = n => rs.filter(r => r.n === n);
  const rec = sum(by('Receita'), 'v'), des = sum(by('Despesa'), 'v');
  const desp = by('Despesa');
  return {rec, des, res: rec + des, nf: sum(by('Receita Nota Fiscal'), 'v'), apl: sum(by('Aplicação financeira'), 'v'),
    aPagar: -sum(desp, 'a'), vPagar: -sum(desp, 've'), aReceber: sum(by('Receita'), 'a'), n: rs.length};
}

// ---------- barras ----------
function bars(items, opt = {}) {
  if (!items.length) return '<p class="mut">Sem lançamentos para este filtro.</p>';
  const max = Math.max(...items.map(i => Math.abs(i.v))) || 1;
  return items.map(i => {
    const w = Math.abs(i.v) / max * (opt.div ? 50 : 100);
    const pos = opt.div ? (i.v >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`) : `left:0;width:${w}%`;
    const clk = opt.kind ? ` clk" role="button" tabindex="0" data-kind="${opt.kind}" data-key="${esc(i.k)}" aria-label="Ver lançamentos de ${esc(i.k)}` : '';
    return `<div class="br${clk}"${i.hl ? ' style="font-weight:700"' : ''}><span class="n" title="${esc(i.k)}">${esc(i.k)}</span>`
      + `<span class="trk${opt.div ? ' dv' : ''}"><i class="${i.v < 0 || opt.neg ? 'ng' : ''}" style="${pos}"></i></span>`
      + `<span class="num ${opt.div ? cls(i.v) : ''}">${compact(i.v)}</span></div>`;
  }).join('');
}
const groupSum = (rs, key, f = 'v') => { const m = new Map(); for (const r of rs) m.set(r[key], (m.get(r[key]) || 0) + r[f]); return m; };

// ---------- PAINEL ----------
function kpi(t, v, d, c = '') { return `<div class="kpi"><h3>${esc(t)}</h3><div class="v ${c}">${v}</div><div class="d">${d}</div></div>`; }
function vsTxt(cur, prev, y, inverse) {
  const p = varp(prev, cur); if (p === null) return `Sem dados de ${y}`;
  const better = inverse ? p < 0 : p > 0;
  return `<span class="${better ? 'pos' : 'neg'}">${p > 0 ? '+' : ''}${pct(p)}</span> vs ${y}`;
}
function renderPainel() {
  const y = +$('p-ano').value, cc = $('p-cc').value;
  if (!y) return;
  const t = totals(pick(y, cc)), t0 = totals(pick(y - 1, cc));
  const who = cc === TODOS ? '' : ` em ${cc}`;
  $('p-title').textContent = !t.rec && !t.des ? `Sem lançamentos${who} em ${y}`
    : t.res >= 0 ? `Em ${y}${who}, as receitas superam as despesas em ${compact(t.res)}`
    : `Em ${y}${who}, as despesas superam as receitas em ${compact(-t.res)}`;
  $('p-k1').innerHTML = kpi('Receitas', money0(t.rec), vsTxt(t.rec, t0.rec, y - 1))
    + kpi('Despesas', money0(-t.des), vsTxt(-t.des, -t0.des, y - 1, true))
    + kpi('Resultado (receitas − despesas)', money0(t.res), vsTxt(t.res, t0.res, y - 1), cls(t.res))
    + kpi('Margem sobre receitas', pct(t.rec ? t.res / t.rec : null), 'Quanto sobra de cada R$ 1 recebido', cls(t.res));
  $('p-k2').innerHTML = kpi('Em aberto a pagar', money0(t.aPagar), 'Despesas ainda não baixadas')
    + kpi('Vencido a pagar', money0(t.vPagar), 'Parcelas com vencimento passado', t.vPagar > 0 ? 'neg' : '')
    + kpi('Nota Fiscal Paulista', money0(t.nf), 'Fora do resultado do ano')
    + kpi('Aplicação no banco', money0(t.apl), 'Fora do resultado do ano');
  const ry = pick(y, null).filter(r => r.n === 'Receita' || r.n === 'Despesa');
  const byc = [...groupSum(ry, 'cc')].map(([k, v]) => ({k, v, hl: k === cc})).filter(i => Math.abs(i.v) > 0.005).sort((a, b) => b.v - a.v);
  $('p-cc-bars').innerHTML = bars(byc, {div: true, kind: 'cc'});
  const rs = pick(y, cc);
  const dsp = [...groupSum(rs.filter(r => r.n === 'Despesa'), 'cat')].map(([k, v]) => ({k, v: -v})).sort((a, b) => b.v - a.v);
  const rec = [...groupSum(rs.filter(r => r.n === 'Receita'), 'cat')].map(([k, v]) => ({k, v})).sort((a, b) => b.v - a.v);
  const share = (l, tot) => l.length ? `As 10 primeiras somam ${pct(l.slice(0, 10).reduce((s, i) => s + i.v, 0) / (tot || 1))} do total de ${compact(tot)}${who}.` : '';
  $('p-dsub').textContent = (share(dsp, -t.des) + ' Clique numa categoria para ver as despesas.').trim(); $('p-rsub').textContent = (share(rec, t.rec) + ' Clique numa categoria para ver os lançamentos.').trim();
  $('p-desp').innerHTML = bars(dsp.slice(0, 10), {neg: true, kind: 'des'}) + (dsp.length > 10 ? `<details class="mais"><summary>Ver as outras ${dsp.length - 10} categorias</summary>${bars(dsp.slice(10), {neg: true, kind: 'des'})}</details>` : '');
  $('p-rec').innerHTML = bars(rec.slice(0, 10), {kind: 'rec'}) + (rec.length > 10 ? `<details class="mais"><summary>Ver as outras ${rec.length - 10} categorias</summary>${bars(rec.slice(10), {kind: 'rec'})}</details>` : '');
}

// ---------- COMPARATIVO ----------
function renderComp() {
  const a = +$('c-a').value, b = +$('c-b').value;
  if (!a || !b) return;
  $('c-title').textContent = `Comparativo ${a} × ${b}`;
  const A = totals(pick(a, null)), B = totals(pick(b, null));
  const line = (t, f, kind = 'm') => {
    const va = f(A), vb = f(B);
    const show = v => kind === 'p' ? pct(v) : kind === 'n' ? INT.format(v) : money(v);
    const dv = kind === 'p' ? (va == null || vb == null ? null : vb - va) : vb - va;
    const dvs = kind === 'p' ? (dv == null ? '—' : (dv * 100).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' p.p.') : kind === 'n' ? INT.format(dv) : money(dv);
    return `<tr><td>${esc(t)}</td><td class="num ${cls(va)}">${show(va)}</td><td class="num ${cls(vb)}">${show(vb)}</td><td class="num ${cls(dv)}">${dvs}</td><td class="num">${kind === 'p' ? '' : pct(varp(va, vb))}</td></tr>`;
  };
  $('c-res').innerHTML = `<thead><tr><th>Indicador</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Variação (R$)</th><th class="num">Variação (%)</th></tr></thead><tbody>`
    + line('Receitas (sem Nota Fiscal)', t => t.rec) + line('Despesas', t => t.des) + line('Resultado do ano', t => t.res)
    + line('Receita Nota Fiscal Paulista', t => t.nf) + line('Aplicação no banco', t => t.apl)
    + line('Saldo total (resultado + NF + aplicação)', t => t.res + t.nf + t.apl)
    + line('Em aberto a pagar', t => t.aPagar) + line('Vencido a pagar', t => t.vPagar)
    + line('Margem do resultado sobre receitas', t => t.rec ? t.res / t.rec : null, 'p') + line('Nº de lançamentos', t => t.n, 'n') + '</tbody>';
  // por centro
  const cs = centers().map(cc => { const x = totals(pick(a, cc)), z = totals(pick(b, cc));
    return {cc, ra: x.rec, rb2: z.rec, da: x.des, db: z.des, resa: x.res, rb: z.res, dv: z.res - x.res, dp: varp(x.res, z.res)}; })
    .filter(r => r.ra || r.rb2 || r.da || r.db);
  const {k, d} = st.cSort;
  cs.sort((p, q) => k === 'cc' ? d * coll.compare(p.cc, q.cc) : d * ((p[k] ?? -Infinity) - (q[k] ?? -Infinity)));
  const H = [['cc', 'Centro de custo'], ['ra', `Receitas ${a}`], ['rb2', `Receitas ${b}`], ['da', `Despesas ${a}`], ['db', `Despesas ${b}`], ['resa', `Resultado ${a}`], ['rb', `Resultado ${b}`], ['dv', 'Variação (R$)'], ['dp', 'Variação (%)']];
  const tot = f => cs.reduce((s, r) => s + r[f], 0);
  $('c-cc').innerHTML = `<thead><tr>${H.map(([kk, t]) => `<th data-k="${kk}" class="${kk === 'cc' ? '' : 'num'}">${esc(t)}${kk === k ? (d > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead><tbody>`
    + cs.map(r => `<tr><td>${esc(r.cc)}</td>${['ra', 'rb2', 'da', 'db', 'resa', 'rb', 'dv'].map(f => `<td class="num ${cls(r[f])}">${N2.format(r[f])}</td>`).join('')}<td class="num ${cls(r.dp)}">${pct(r.dp)}</td></tr>`).join('')
    + `<tr class="tot"><td>Total (sem Nota Fiscal e aplicação)</td>${['ra', 'rb2', 'da', 'db', 'resa', 'rb', 'dv'].map(f => `<td class="num ${cls(tot(f))}">${N2.format(tot(f))}</td>`).join('')}<td class="num">${pct(varp(tot('resa'), tot('rb')))}</td></tr></tbody>`;
  // categorias
  const key = r => r.cat + '\u0001' + r.n;
  const ma = groupSum(pick(a, null).filter(r => r.n === 'Receita' || r.n === 'Despesa').map(r => ({...r, kk: key(r)})), 'kk');
  const mb = groupSum(pick(b, null).filter(r => r.n === 'Receita' || r.n === 'Despesa').map(r => ({...r, kk: key(r)})), 'kk');
  const cats = [...new Set([...ma.keys(), ...mb.keys()])].map(kk => { const va = ma.get(kk) || 0, vb = mb.get(kk) || 0; const [cat, n] = kk.split('\u0001');
    return {cat, n, va, vb, dv: vb - va, dp: varp(va, vb)}; }).sort((p, q) => Math.abs(q.dv) - Math.abs(p.dv)).slice(0, 15);
  $('c-cat').innerHTML = `<thead><tr><th>Categoria</th><th>Natureza</th><th class="num">${a}</th><th class="num">${b}</th><th class="num">Variação (R$)</th><th class="num">Variação (%)</th></tr></thead><tbody>`
    + cats.map(c => `<tr><td>${esc(c.cat)}</td><td><span class="tag">${esc(c.n)}</span></td><td class="num ${cls(c.va)}">${N2.format(c.va)}</td><td class="num ${cls(c.vb)}">${N2.format(c.vb)}</td><td class="num ${cls(c.dv)}">${N2.format(c.dv)}</td><td class="num ${cls(c.dp)}">${pct(c.dp)}</td></tr>`).join('') + '</tbody>';
}

// ---------- RELATÓRIO ----------
function relData() {
  const cc = $('r-cc').value, y = +$('r-ano').value, y0 = y - 1;
  const A = totals(pick(y0, cc)), B = totals(pick(y, cc));
  const res = [
    ['Receitas (sem Nota Fiscal)', 'Compõe o resultado do ano', t => t.rec], ['Despesas', 'Compõe o resultado do ano', t => t.des],
    ['Resultado do ano', 'Receitas − despesas', t => t.res], ['Receita Nota Fiscal Paulista', 'Fora do resultado do ano', t => t.nf],
    ['Aplicação no banco', 'Fora do resultado do ano', t => t.apl], ['Saldo total do centro', 'Resultado + Nota Fiscal + aplicação', t => t.res + t.nf + t.apl],
    ['Em aberto a pagar', 'Parcelas ainda não baixadas', t => t.aPagar], ['Vencido a pagar', 'Parcelas vencidas e não baixadas', t => t.vPagar],
    ['Margem do resultado sobre receitas', 'Resultado ÷ receitas (variação em p.p.)', t => t.rec ? t.res / t.rec : null, 'p']
  ].map(([t, o, f, k]) => ({t, o, a: f(A), b: f(B), p: k === 'p'}));
  const rs = pick(y, cc);
  const m = new Map();
  for (const r of rs) { const g = m.get(r.cat) || {cat: r.cat, rows: [], v: 0, a: 0, ve: 0, b: 0, nat: new Map()};
    g.rows.push(r); g.v += r.v; g.a += r.a; g.ve += r.ve; g.b += r.b; g.nat.set(r.n, (g.nat.get(r.n) || 0) + 1); m.set(r.cat, g); }
  const cats = [...m.values()].map(g => ({...g, n: [...g.nat].sort((p, q) => q[1] - p[1])[0][0]}))
    .sort((p, q) => (q.v >= 0) - (p.v >= 0) || (q.v >= 0 ? q.v - p.v : p.v - q.v));
  return {cc, y, y0, res, cats};
}
function renderRel() {
  if (!$('r-ano').value) return;
  const D = relData();
  $('r-title').textContent = D.cc === TODOS ? 'Relatório de todos os centros de custo' : `Relatório: ${D.cc}`;
  $('r-sub').textContent = `Detalhamento de ${D.y}, comparado com ${D.y0}. Emitido em ${new Date().toLocaleDateString('pt-BR')}.`;
  $('r-rsub').textContent = `Nota Fiscal Paulista (somente receitas) e aplicação no banco ficam fora do resultado do ano.`;
  $('r-res').innerHTML = `<thead><tr><th>Indicador</th><th>Observação</th><th class="num">${D.y0}</th><th class="num">${D.y}</th><th class="num">Variação (R$)</th><th class="num">Variação (%)</th></tr></thead><tbody>`
    + D.res.map(r => r.p
      ? `<tr><td>${esc(r.t)}</td><td class="mut">${esc(r.o)}</td><td class="num">${pct(r.a)}</td><td class="num">${pct(r.b)}</td><td class="num">${r.a == null || r.b == null ? '—' : ((r.b - r.a) * 100).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' p.p.'}</td><td></td></tr>`
      : `<tr${r.t.startsWith('Resultado') || r.t.startsWith('Saldo') ? ' class="tot"' : ''}><td>${esc(r.t)}</td><td class="mut">${esc(r.o)}</td><td class="num ${cls(r.a)}">${money(r.a)}</td><td class="num ${cls(r.b)}">${money(r.b)}</td><td class="num ${cls(r.b - r.a)}">${money(r.b - r.a)}</td><td class="num">${pct(varp(r.a, r.b))}</td></tr>`).join('') + '</tbody>';
  const all = D.cc === TODOS;
  const tv = D.cats.reduce((s, c) => s + c.v, 0), ta = D.cats.reduce((s, c) => s + c.a, 0), tve = D.cats.reduce((s, c) => s + c.ve, 0), tb = D.cats.reduce((s, c) => s + c.b, 0);
  $('r-det').innerHTML = `<thead><tr><th>Categoria</th><th class="num">Lançamentos</th><th class="num">Valor</th><th class="num">Em aberto</th><th class="num">Vencido</th><th class="num">Baixado (líquido)</th><th>Natureza</th></tr></thead><tbody>`
    + (D.cats.length ? D.cats.map((c, i) => {
      const open = st.open.has(c.cat);
      let h = `<tr class="cat${open ? ' open' : ''}" data-cat="${esc(c.cat)}" tabindex="0"><td>${esc(c.cat)}</td><td class="num">${INT.format(c.rows.length)}</td><td class="num ${cls(c.v)}">${N2.format(c.v)}</td><td class="num ${cls(c.a)}">${N2.format(c.a)}</td><td class="num ${cls(c.ve)}">${N2.format(c.ve)}</td><td class="num ${cls(c.b)}">${N2.format(c.b)}</td><td><span class="tag">${esc(c.n)}</span></td></tr>`;
      if (open) h += c.rows.slice().sort((p, q) => Math.abs(q.v) - Math.abs(p.v)).map(r => `<tr class="sub"><td>${esc(r.d)}${r.m ? ` <span class="tag">${MESES[r.m - 1]}</span>` : ''}${all ? ` <span class="tag">${esc(r.cc)}</span>` : ''}</td><td></td><td class="num ${cls(r.v)}">${N2.format(r.v)}</td><td class="num ${cls(r.a)}">${N2.format(r.a)}</td><td class="num ${cls(r.ve)}">${N2.format(r.ve)}</td><td class="num ${cls(r.b)}">${N2.format(r.b)}</td><td></td></tr>`).join('');
      return h; }).join('')
      + `<tr class="tot"><td>Total</td><td class="num">${INT.format(D.cats.reduce((s, c) => s + c.rows.length, 0))}</td><td class="num ${cls(tv)}">${N2.format(tv)}</td><td class="num ${cls(ta)}">${N2.format(ta)}</td><td class="num ${cls(tve)}">${N2.format(tve)}</td><td class="num ${cls(tb)}">${N2.format(tb)}</td><td></td></tr>`
      : `<tr><td colspan="7" class="mut">Sem lançamentos para ${esc(D.cc)} em ${D.y}.</td></tr>`) + '</tbody>';
}
function relTable(sep) {
  const D = relData(), num = v => sep === ';' ? numCSV(v) : numCSV(v), c = s => sep === ';' ? cellCSV(s) : String(s).replace(/\t|\n/g, ' ');
  const L = [[`Relatório por centro de custo — ${D.cc}`], [`Ano do detalhamento: ${D.y}`], [],
    ['Indicador', 'Observação', D.y0, D.y, 'Variação (R$)'], ...D.res.map(r => [r.t, r.o, r.a == null ? '' : num(r.a), r.b == null ? '' : num(r.b), r.p ? '' : num(r.b - r.a)]), [],
    ['Categoria', 'Descrição', 'Centro de custo', 'Valor', 'Em aberto', 'Vencido', 'Baixado (líquido)', 'Natureza']];
  for (const g of D.cats) { L.push([g.cat, '(total da categoria)', '', num(g.v), num(g.a), num(g.ve), num(g.b), g.n]);
    for (const r of g.rows) L.push([g.cat, r.d, r.cc, num(r.v), num(r.a), num(r.ve), num(r.b), r.n]); }
  return {txt: L.map(l => l.map(c).join(sep)).join('\r\n'), name: `Relatorio ${D.cc === TODOS ? 'todos os centros' : D.cc} ${D.y}`.replace(/[^\p{L}\p{N} ._-]/gu, '')};
}

// ---------- DETALHE (clique numa barra do Painel) ----------
let detRows = [], detInfo = {};
function openDet(kind, key) {
  const y = +$('p-ano').value, cc = $('p-cc').value;
  let rs, titulo, sub;
  if (kind === 'cc') { rs = pick(y, key).filter(r => r.n === 'Receita' || r.n === 'Despesa'); titulo = key; sub = `Receitas e despesas do centro em ${y}`; }
  else { const n = kind === 'des' ? 'Despesa' : 'Receita'; rs = pick(y, cc).filter(r => r.n === n && r.cat === key);
    titulo = key; sub = `${kind === 'des' ? 'Despesas' : 'Receitas'} de ${y}${cc === TODOS ? ', todos os centros' : ' — ' + cc}`; }
  const sg = kind === 'des' ? -1 : 1;
  detRows = rs.slice().sort((a, b) => (a.m || 13) - (b.m || 13) || sg * (b.v - a.v));
  detInfo = {kind, key, y, cc, titulo, sub, sg};
  const tot = sum(rs, 'v') * sg, ab = sum(rs, 'a') * sg, ve = sum(rs, 've') * sg;
  $('dt-t').textContent = titulo; $('dt-s').textContent = sub;
  $('dt-k').innerHTML = kpi(kind === 'cc' ? 'Resultado (receitas − despesas)' : 'Total', money(tot), `${INT.format(rs.length)} lançamentos`, cls(tot))
    + kpi('Em aberto', money(ab), 'Ainda não baixado') + kpi('Vencido', money(ve), 'Vencimento passado', ve > 0 && kind !== 'rec' ? 'neg' : '');
  const pm = Array(13).fill(0); for (const r of rs) pm[r.m ? r.m - 1 : 12] += r.v * sg;
  const idx = [...Array(13).keys()].filter(i => pm[i]);
  const mx = Math.max(...idx.map(i => Math.abs(pm[i])), 1);
  $('dt-m').innerHTML = idx.length > 1 || (idx.length && idx[0] !== 12) ? idx.map(i => `<div class="mb"><div class="mbp"><i class="${pm[i] < 0 || kind === 'des' ? 'd' : 'r'}" style="height:${Math.abs(pm[i]) / mx * 100}%;opacity:1"></i></div><span>${i === 12 ? 'Sem mês' : MESES[i]}</span><b>${compact(pm[i])}</b></div>`).join('') : '';
  const showCc = kind !== 'cc' && cc === TODOS, showCat = kind === 'cc';
  $('dt-tab').innerHTML = `<thead><tr><th>Mês</th><th>Descrição</th>${showCc ? '<th>Centro de custo</th>' : ''}${showCat ? '<th>Categoria</th><th>Natureza</th>' : ''}<th class="num">Valor</th><th class="num">Em aberto</th><th class="num">Vencido</th><th class="num">Baixado</th></tr></thead><tbody>`
    + detRows.map(r => `<tr><td>${r.m ? MESES[r.m - 1] : '–'}</td><td>${esc(r.d)}</td>${showCc ? `<td>${esc(r.cc)}</td>` : ''}${showCat ? `<td>${esc(r.cat)}</td><td><span class="tag">${esc(r.n)}</span></td>` : ''}${['v', 'a', 've', 'b'].map(f => `<td class="num ${cls(r[f])}">${N2.format(r[f])}</td>`).join('')}</tr>`).join('')
    + `<tr class="tot"><td colspan="${2 + (showCc ? 1 : 0) + (showCat ? 2 : 0)}">Total</td>${['v', 'a', 've', 'b'].map(f => `<td class="num ${cls(sum(rs, f))}">${N2.format(sum(rs, f))}</td>`).join('')}</tr></tbody>`;
  const dlg = $('dt');
  if (!dlg.open) { try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); } }
  dlg.querySelector('.dtb').scrollTop = 0;
}
function detTable(sep) {
  const c = s => sep === ';' ? cellCSV(s) : String(s).replace(/\t|\n/g, ' ');
  const L = [[`${detInfo.titulo} — ${detInfo.sub}`], [], ['Mês', 'Descrição', 'Centro de custo', 'Categoria', 'Natureza', 'Valor', 'Em aberto', 'Vencido', 'Baixado (líquido)'],
    ...detRows.map(r => [r.m ? MESES[r.m - 1] : '', r.d, r.cc, r.cat, r.n, numCSV(r.v), numCSV(r.a), numCSV(r.ve), numCSV(r.b)])];
  return L.map(l => l.map(c).join(sep)).join('\r\n');
}

// ---------- RELATÓRIO MENSAL ----------
const mesOf = r => r.m ? r.m - 1 : 12;   // índice 12 = sem mês
function porMes(rs) { const a = Array(13).fill(0); for (const r of rs) a[mesOf(r)] += r.v; return a; }
function mData() {
  const y = +$('m-ano').value, cc = $('m-cc').value;
  const rs = pick(y, cc);
  const rec = porMes(rs.filter(r => r.n === 'Receita')), des = porMes(rs.filter(r => r.n === 'Despesa')).map(v => -v);
  const res = rec.map((v, i) => v - des[i]);
  const semMes = rs.filter(r => !r.m).length;
  const cats = new Map();
  for (const r of rs.filter(r => r.n === 'Despesa')) {
    const g = cats.get(r.cat) || {cat: r.cat, m: Array(13).fill(0), it: new Map()};
    g.m[mesOf(r)] -= r.v;
    const kd = r.d + (cc === TODOS ? '\u0001' + r.cc : '');
    const d = g.it.get(kd) || {d: r.d, cc: r.cc, m: Array(13).fill(0)}; d.m[mesOf(r)] -= r.v; g.it.set(kd, d);
    cats.set(r.cat, g);
  }
  const tot = a => a.reduce((s, v) => s + v, 0);
  const list = [...cats.values()].map(g => ({...g, t: tot(g.m), its: [...g.it.values()].map(d => ({...d, t: tot(d.m)})).sort((p, q) => q.t - p.t)})).sort((p, q) => q.t - p.t);
  const ate = Math.max(-1, ...rs.filter(r => r.m).map(r => r.m - 1));
  return {y, cc, rec, des, res, list, semMes, n: rs.length, ate, tot, hasSem: semMes > 0};
}
function renderMensal() {
  if (!$('m-ano').value) return;
  const D = mData();
  const cols = [...Array(12).keys()].filter(i => i <= Math.max(D.ate, 0) || D.list.some(c => c.m[i]));
  if (!cols.length && !D.hasSem) cols.push(0);
  const ex = D.hasSem ? [12] : [];
  const C = cols.concat(ex), lab = i => i === 12 ? 'Sem mês' : MESES[i];
  const totD = D.tot(D.des);
  $('m-title').textContent = D.cc === TODOS ? `Despesas mês a mês em ${D.y}` : `Despesas mês a mês em ${D.y}: ${D.cc}`;
  $('m-sub').textContent = `Valores pelo mês de vencimento, como no relatório "Análise por centros de custo" do Conta Azul. Emitido em ${new Date().toLocaleDateString('pt-BR')}.`;
  $('m-aviso').innerHTML = D.hasSem ? `<div class="msg"><b>${INT.format(D.semMes)} lançamentos de ${D.y} estão sem mês</b>: eles vieram da planilha, que não tem a data. Clique em <b>Buscar no Conta Azul</b> para trazer os números com o mês de cada parcela; enquanto isso eles aparecem na coluna "Sem mês".</div>` : '';
  // resumo
  const row = (t, a, bold, k) => `<tr${bold ? ' class="tot"' : ''}><td>${t}</td>${C.map(i => `<td class="num ${cls(a[i])}">${a[i] ? N2.format(a[i]) : '–'}</td>`).join('')}<td class="num ${cls(D.tot(a))}"><b>${N2.format(D.tot(a))}</b></td></tr>`;
  $('m-res').innerHTML = `<thead><tr><th>Indicador</th>${C.map(i => `<th class="num">${lab(i)}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>`
    + row('Receitas', D.rec) + row('Despesas', D.des) + row('Resultado', D.res, true) + '</tbody>';
  // barras de despesas por mês
  const mx = Math.max(...C.map(i => Math.max(D.des[i], D.rec[i])), 1);
  $('m-bars').innerHTML = C.map(i => `<div class="mb"><div class="mbp"><i class="r" style="height:${D.rec[i] / mx * 100}%" title="Receitas ${lab(i)}: ${money0(D.rec[i])}"></i><i class="d" style="height:${D.des[i] / mx * 100}%" title="Despesas ${lab(i)}: ${money0(D.des[i])}"></i></div><span>${lab(i)}</span><b>${compact(D.des[i])}</b></div>`).join('');
  // despesas por categoria, expansível
  $('m-det').innerHTML = `<thead><tr><th>Categoria de despesa</th>${C.map(i => `<th class="num">${lab(i)}</th>`).join('')}<th class="num">Total</th><th class="num">% do total</th></tr></thead><tbody>`
    + (D.list.length ? D.list.map(g => {
      const open = st.mOpen.has(g.cat);
      let h = `<tr class="cat${open ? ' open' : ''}" data-cat="${esc(g.cat)}" tabindex="0"><td>${esc(g.cat)}</td>${C.map(i => `<td class="num">${g.m[i] ? N2.format(g.m[i]) : '–'}</td>`).join('')}<td class="num"><b>${N2.format(g.t)}</b></td><td class="num">${pct(totD ? g.t / totD : null)}</td></tr>`;
      if (open) h += g.its.map(d => `<tr class="sub"><td>${esc(d.d)}${D.cc === TODOS ? ` <span class="tag">${esc(d.cc)}</span>` : ''}</td>${C.map(i => `<td class="num">${d.m[i] ? N2.format(d.m[i]) : ''}</td>`).join('')}<td class="num">${N2.format(d.t)}</td><td></td></tr>`).join('');
      return h; }).join('') + `<tr class="tot"><td>Total de despesas</td>${C.map(i => `<td class="num">${N2.format(D.des[i])}</td>`).join('')}<td class="num">${N2.format(totD)}</td><td class="num">100%</td></tr>`
      : `<tr><td colspan="${C.length + 3}" class="mut">Sem despesas para este filtro.</td></tr>`) + '</tbody>';
}
function mTable(sep) {
  const D = mData(), c = s => sep === ';' ? cellCSV(s) : String(s).replace(/\t|\n/g, ' ');
  const C = [...Array(12).keys()].concat(D.hasSem ? [12] : []), lab = i => i === 12 ? 'Sem mês' : MESES[i];
  const L = [[`Relatório mensal de despesas — ${D.cc} — ${D.y}`], [], ['Indicador', ...C.map(lab), 'Total'],
    ['Receitas', ...C.map(i => numCSV(D.rec[i])), numCSV(D.tot(D.rec))], ['Despesas', ...C.map(i => numCSV(D.des[i])), numCSV(D.tot(D.des))],
    ['Resultado', ...C.map(i => numCSV(D.res[i])), numCSV(D.tot(D.res))], [],
    ['Categoria', 'Descrição', 'Centro de custo', ...C.map(lab), 'Total']];
  for (const g of D.list) { L.push([g.cat, '(total da categoria)', '', ...C.map(i => numCSV(g.m[i])), numCSV(g.t)]);
    for (const d of g.its) L.push([g.cat, d.d, d.cc, ...C.map(i => numCSV(d.m[i])), numCSV(d.t)]); }
  L.push(['Total de despesas', '', '', ...C.map(i => numCSV(D.des[i])), numCSV(D.tot(D.des))]);
  return {txt: L.map(l => l.map(c).join(sep)).join('\r\n'), name: `Relatorio mensal ${D.cc === TODOS ? 'todos os centros' : D.cc} ${D.y}`.replace(/[^\p{L}\p{N} ._-]/gu, '')};
}

// ---------- LANÇAMENTOS ----------
function lRows() {
  const q = $('l-q').value.trim().toLocaleLowerCase('pt-BR'), y = $('l-ano').value, cc = $('l-cc').value, n = $('l-nat').value;
  let rs = R.filter(r => (y === 'Todos' || r.y === +y) && (cc === 'Todos' || r.cc === cc) && (n === 'Todas' || r.n === n)
    && (!q || (r.d + ' ' + r.cat + ' ' + r.cc).toLocaleLowerCase('pt-BR').includes(q)));
  const {k, d} = st.lSort;
  rs = rs.slice().sort((p, q2) => (k === 'm' || typeof p[k] === 'number') ? d * ((p[k] || 0) - (q2[k] || 0)) : d * coll.compare(p[k], q2[k]));
  return rs;
}
function renderLanc() {
  const rs = lRows(), PS = 100, pages = Math.max(1, Math.ceil(rs.length / PS));
  st.lPage = Math.min(st.lPage, pages - 1);
  const t = totals(rs);
  $('l-k').innerHTML = kpi('Lançamentos', INT.format(rs.length), 'No filtro atual') + kpi('Soma dos valores', money0(sum(rs, 'v')), 'Receitas e despesas juntas', cls(sum(rs, 'v')))
    + kpi('Receitas', money0(t.rec), 'Natureza receita') + kpi('Despesas', money0(-t.des), 'Natureza despesa');
  const H = [['y', 'Ano'], ['m', 'Mês'], ['cc', 'Centro de custo'], ['cat', 'Categoria'], ['d', 'Descrição'], ['n', 'Natureza'], ['v', 'Valor'], ['a', 'Em aberto'], ['ve', 'Vencido'], ['b', 'Baixado']];
  const isN = kk => ['v', 'a', 've', 'b'].includes(kk);
  $('l-tab').innerHTML = `<thead><tr>${H.map(([kk, tt]) => `<th data-k="${kk}" class="${isN(kk) ? 'num' : ''}">${tt}${st.lSort.k === kk ? (st.lSort.d > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead><tbody>`
    + (rs.length ? rs.slice(st.lPage * PS, st.lPage * PS + PS).map(r => `<tr><td>${r.y}</td><td>${r.m ? MESES[r.m - 1] : ''}</td><td>${esc(r.cc)}</td><td>${esc(r.cat)}</td><td>${esc(r.d)}</td><td><span class="tag">${esc(r.n)}</span></td>${['v', 'a', 've', 'b'].map(f => `<td class="num ${cls(r[f])}">${N2.format(r[f])}</td>`).join('')}</tr>`).join('')
      : '<tr><td colspan="10" class="mut">Nenhum lançamento encontrado.</td></tr>') + '</tbody>';
  $('l-pg').innerHTML = pages > 1 ? `<button class="btn" type="button" data-pg="-1" ${st.lPage ? '' : 'disabled'}>Anterior</button><span>Página ${st.lPage + 1} de ${pages}</span><button class="btn" type="button" data-pg="1" ${st.lPage < pages - 1 ? '' : 'disabled'}>Próxima</button>` : '';
}
function lTable(sep) {
  const c = s => sep === ';' ? cellCSV(s) : String(s).replace(/\t|\n/g, ' ');
  const L = [['Ano', 'Mês', 'Centro de custo', 'Categoria', 'Descrição', 'Natureza', 'Valor', 'Em aberto', 'Vencido', 'Baixado (líquido)'],
    ...lRows().map(r => [r.y, r.m || '', r.cc, r.cat, r.d, r.n, numCSV(r.v), numCSV(r.a), numCSV(r.ve), numCSV(r.b)])];
  return L.map(l => l.map(c).join(sep)).join('\r\n');
}

// ---------- CARREGAR: leitura de planilhas ----------
const T = x => x == null ? '' : String(x).trim();
const isNum = x => typeof x === 'number' && isFinite(x);
function headerMap(row, from, to) {
  const m = {}; const tests = [['cc', /centro/i], ['cat', /categ/i], ['d', /descri/i], ['v', /^valor$/i], ['a', /aberto/i], ['ve', /vencid/i], ['b', /baixad/i]];
  for (let c = from; c < to; c++) { const h = T(row[c]); for (const [k, re] of tests) if (m[k] == null && re.test(h)) { m[k] = c; break; } }
  return m.cc != null && m.d != null && m.v != null ? m : null;
}
function parseColumns(aoa, hr, m, end) {
  const out = [], av = []; let cc = '', cat = '', stop = false, after = 0, bad = 0;
  const cols = Object.values(m);
  for (let i = hr + 1; i < aoa.length; i++) {
    const row = aoa[i] || [];
    if (stop) { if (cols.some(c => T(row[c]))) after++; continue; }
    if ([m.cc, m.cat, m.d].some(c => c != null && /^total geral$/i.test(T(row[c])))) { stop = true; continue; }
    if (!cols.some(c => T(row[c]))) continue;
    if (T(row[m.cc])) cc = T(row[m.cc]);
    if (m.cat != null && T(row[m.cat])) cat = T(row[m.cat]);
    const d = T(row[m.d]), v = row[m.v];
    if (!d && !isNum(v)) continue;
    if (!isNum(v)) { bad++; continue; }
    const g = k => m[k] != null && isNum(row[m[k]]) ? row[m[k]] : 0;
    out.push([cc, cat, d, v, g('a'), g('ve'), g('b')]);
  }
  if (after) av.push(`${after} linhas abaixo do "Total geral" foram ignoradas.`);
  if (bad) av.push(`${bad} linhas sem valor numérico foram ignoradas.`);
  if (!stop) av.push('Linha "Total geral" não encontrada; todas as linhas foram lidas.');
  return {rows: out, avisos: av};
}
function parseTree(aoa) {
  const out = []; let cc = '', cat = '', bad = 0, seen = false;
  for (const row of aoa) {
    if (!row) continue;
    const i = row.findIndex(x => T(x) !== '');
    if (i < 0) continue;
    const label = T(row[i]);
    if (/^total geral$/i.test(label)) { seen = true; break; }
    const nums = row.slice(i + 1).filter(isNum);
    if (!nums.length) {
      if (/^(centro de custo|categoria|descri|valor)/i.test(label) || row.slice(i + 1).some(x => /valor/i.test(T(x)))) continue;
      if (/^\d[\d.]*\s/.test(label)) cat = label; else { cc = label; cat = ''; }
      continue;
    }
    if (!cc) { bad++; continue; }
    const [v, , a = 0, ve = 0, b = v] = nums.length >= 5 ? nums : [nums[0], 0, nums[1] ?? 0, nums[2] ?? 0, nums[3] ?? nums[0]];
    out.push([cc, cat, label, v, a, ve, b]);
  }
  const av = []; if (!seen) av.push('Linha "Total geral" não encontrada; todas as linhas foram lidas.');
  if (bad) av.push(`${bad} linhas com valor mas sem centro de custo foram ignoradas.`);
  return {rows: out, avisos: av};
}
function parseWorkbook(wb) {
  const names = wb.SheetNames.slice().sort((a, b) => (/fonte/i.test(b)) - (/fonte/i.test(a)));
  for (const nm of names) {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[nm], {header: 1, raw: true, defval: null});
    if (!aoa.length) continue;
    // 1) blocos "ANO DE 2026"
    for (let r = 0; r < Math.min(4, aoa.length); r++) {
      const ys = (aoa[r] || []).map((x, c) => ({c, m: /ANO\s+DE\s+(\d{4})/i.exec(T(x))})).filter(o => o.m);
      if (!ys.length) continue;
      const blocks = ys.map((o, k) => { const end = k + 1 < ys.length ? ys[k + 1].c : o.c + 12;
        for (let h = r + 1; h < Math.min(r + 4, aoa.length); h++) { const m = headerMap(aoa[h] || [], o.c, end);
          if (m) return {y: +o.m[1], ...parseColumns(aoa, h, m, end)}; } return null; }).filter(Boolean);
      if (blocks.length) return {formato: `Planilha NABEM — aba ${nm}`, blocks};
    }
    // 2) colunas de um ano só
    for (let h = 0; h < Math.min(15, aoa.length); h++) {
      const m = headerMap(aoa[h] || [], 0, (aoa[h] || []).length);
      if (m) return {formato: `Tabela por colunas — aba ${nm}`, blocks: [{y: null, ...parseColumns(aoa, h, m)}]};
    }
    // 3) árvore centro → categoria → parcela
    const t = parseTree(aoa);
    if (t.rows.length) return {formato: `Relatório em árvore (Conta Azul) — aba ${nm}`, blocks: [{y: null, ...t}]};
  }
  return null;
}

// ---------- CARREGAR: Conta Azul (colar) ----------
function fromContaAzul(txt) {
  const t = String(txt || '').trim();
  if (!t.startsWith('NABEM-CONTAAZUL:')) return null;
  const p = JSON.parse(t.slice(16));
  const ok = r => Array.isArray(r) && (r.length === 7 || r.length === 8) && typeof r[0] === 'string' && [3, 4, 5, 6].every(i => typeof r[i] === 'number' && isFinite(r[i]));
  const blocks = Object.keys(p.anos || {}).filter(y => /^\d{4}$/.test(y)).map(y => {
    const all = p.anos[y] || [], rows = all.filter(ok).map(r => [String(r[0]), String(r[1]), String(r[2]), r[3], r[4], r[5], r[6], (r[7] >= 1 && r[7] <= 12) ? r[7] : null]);
    const av = all.length - rows.length ? [`${all.length - rows.length} linhas fora do formato foram ignoradas.`] : [];
    return {y: +y, rows, avisos: av}; }).sort((a, b) => a.y - b.y);
  const parcelas = [];
  for (const y of Object.keys(p.parcelas || {}).filter(y => /^\d{4}$/.test(y))) for (const a of p.parcelas[y] || []) {
    if (!Array.isArray(a) || !a[0] || !isFinite(a[3])) continue;
    parcelas.push({id: String(a[0]), ano: +y, venc: a[1] || null, pag: a[2] || null, valor: a[3], pago: a[4] || 0, aberto: a[5] || 0, nome: a[6] || '', doc: a[7] || '', conta: a[8] || '',
      descricao: a[9] || '', categoria: a[10] || '', centro: a[11] || '', status: a[12] || ''}); }
  return {formato: `Conta Azul: ${p.relatorio || 'relatório'}, gerado em ${dateBR(p.geradoEm)}`, file: 'Conta Azul (automático)', blocks, parcelas};
}
function onPaste(txt) {
  const box = $('u-prev');
  try {
    const p = fromContaAzul(txt);
    if (!p) { box.innerHTML = '<div class="msg">Isso não parece ter vindo do favorito NABEM ← Conta Azul. Clique em <b>Copiar dados</b> na janelinha do Conta Azul e cole de novo.</div>'; return; }
    if (!p.blocks.some(b => b.rows.length)) { box.innerHTML = '<div class="msg">Os dados colados não têm lançamentos.</div>'; return; }
    st.pending = p; renderPreview(); box.scrollIntoView({block: 'start', behavior: 'smooth'});
  } catch (e) { box.innerHTML = `<div class="msg">Não consegui ler os dados colados (${esc(e.message || e)}). Copie de novo no Conta Azul.</div>`; }
}
let bmCode = '';
fetch('extrator.min.js?v=3').then(r => r.text()).then(c => { bmCode = 'javascript:' + encodeURIComponent(c.trim()); $('u-bm').href = bmCode; }).catch(() => {});

// ---------- CARREGAR: tela ----------
function renderBase() {
  const m = BASE.meta || {};
  const ys = years();
  $('u-base').innerHTML = (m.origem ? `<p style="margin:0 0 8px"><b>${esc(m.origem)}</b><br><span class="mut">Carregada em ${esc(dateBR(m.carregadoEm))}${m.por ? ' por ' + esc(m.por) : ''}</span></p>` : '<p class="mut">A base ainda está vazia. Carregue os dados pelo Conta Azul ou pela planilha.</p>')
    + (ys.length ? `<table><thead><tr><th>Ano</th><th class="num">Lançamentos</th><th class="num">Soma dos valores</th><th class="num">Baixado (líquido)</th></tr></thead><tbody>`
    + ys.map(y => { const rs = pick(y, null); return `<tr><td>${y}</td><td class="num">${INT.format(rs.length)}</td><td class="num ${cls(sum(rs, 'v'))}">${money(sum(rs, 'v'))}</td><td class="num">${money(sum(rs, 'b'))}</td></tr>`; }).join('') + '</tbody></table>' : '')
    + ((m.avisos || []).length ? `<div class="msg"><b>Avisos da última carga</b><br>${m.avisos.map(esc).join('<br>')}</div>` : '')
    + (me.papel === 'editor' ? '' : `<div class="msg">Seu acesso é de leitura: só editores podem trocar a base.</div>`);
  renderHist();
}
function renderHist() {
  if (!history.length) { $('u-hist').innerHTML = '<li class="mut">Nenhuma carga registrada ainda.</li>'; return; }
  $('u-hist').innerHTML = history.map(h => `<li><b>${esc(dateBR(h.quando))}</b> · ${esc(h.origem)}<br><span class="mut">${esc((h.anos || []).join(', '))} · ${INT.format(h.n || 0)} lançamentos · ${esc(h.por || '')}</span></li>`).join('');
}
async function onFile(f) {
  const box = $('u-prev');
  if (!f) return;
  if (!window.XLSX) { box.innerHTML = '<div class="msg">O leitor de Excel ainda não carregou. Aguarde alguns segundos e tente de novo.</div>'; return; }
  box.innerHTML = `<div class="msg ok">Lendo ${esc(f.name)}…</div>`;
  try {
    const wb = XLSX.read(await f.arrayBuffer(), {type: 'array'});
    const p = parseWorkbook(wb);
    if (!p || !p.blocks.some(b => b.rows.length)) { box.innerHTML = '<div class="msg">Não encontrei lançamentos nesse arquivo. Confira se é a planilha NABEM (aba FONTE DE DADOS) ou o relatório "Análise por centros de custo" do Conta Azul.</div>'; return; }
    st.pending = {...p, file: f.name};
    renderPreview();
  } catch (e) { box.innerHTML = `<div class="msg">Não consegui abrir o arquivo: ${esc(e.message || e)}</div>`; }
}
function renderPreview() {
  const p = st.pending, ys = years(), now = new Date().getFullYear();
  const yopts = [...new Set([now, now - 1, ...ys])].sort((a, b) => b - a);
  $('u-prev').innerHTML = `<h3 style="margin:20px 0 6px;font-size:18px">Prévia: ${esc(p.file)}</h3><p class="sub" style="margin:0 0 10px">${esc(p.formato)}</p>`
    + `<div class="scroll"><table><thead><tr><th>Ano</th><th class="num">Lançamentos</th><th class="num">Soma dos valores</th><th class="num">Hoje na base</th></tr></thead><tbody>`
    + p.blocks.map((b, i) => { const y = b.y ?? b.ySel; const cur = y ? pick(y, null) : [];
      return `<tr><td>${b.y ? b.y : `<select data-blk="${i}" aria-label="Ano destes lançamentos"><option value="">Escolha o ano</option>${yopts.map(o => `<option${o === b.ySel ? ' selected' : ''}>${o}</option>`).join('')}</select>`}</td>`
        + `<td class="num">${INT.format(b.rows.length)}</td><td class="num ${cls(sum(b.rows.map(r => ({v: r[3]})), 'v'))}">${money(b.rows.reduce((s, r) => s + r[3], 0))}</td>`
        + `<td class="num mut">${y ? `${INT.format(cur.length)} · ${money(sum(cur, 'v'))}` : '—'}</td></tr>`
        + (b.avisos.length ? `<tr><td colspan="4"><div class="msg" style="margin:4px 0">${b.avisos.map(esc).join('<br>')}</div></td></tr>` : ''); }).join('')
    + '</tbody></table></div>'
    + (p.parcelas && p.parcelas.length ? `<p class="note">Inclui ${INT.format(p.parcelas.length)} parcelas com favorecido e data de pagamento, usadas na Conciliação bancária. As conciliações salvas dos últimos meses são cruzadas de novo automaticamente.</p>` : '')
    + `<p class="note">Ao confirmar, os anos acima substituem os mesmos anos da base. ${me.papel === 'editor' ? 'A nova base fica disponível para toda a equipe.' : 'Seu acesso é de leitura: peça a um editor para confirmar esta carga.'}</p>`
    + `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><button class="btn pri" type="button" id="u-ok" ${p.blocks.every(b => b.y || b.ySel) && me.papel === 'editor' ? '' : 'disabled'}>Confirmar e substituir</button><button class="btn" type="button" id="u-no">Cancelar</button></div><div id="u-res"></div>`;
}
async function applyPending() {
  const p = st.pending; if (!p) return;
  const btn = $('u-ok'); btn.disabled = true; btn.textContent = 'Salvando…';
  const blocks = p.blocks.map(b => ({...b, y: b.y ?? b.ySel}));
  const anos = [...new Set(blocks.map(b => b.y))].sort();
  const linhas = blocks.flatMap(b => b.rows.map(r => ({ano: b.y, mes: r[7] || null, centro: r[0], categoria: r[1], descricao: r[2], valor: r[3], aberto: r[4], vencido: r[5], baixado: r[6]})));
  const avisos = blocks.flatMap(b => b.avisos.map(a => `${b.y}: ${a}`));
  const {data, error} = await sb.rpc('substituir_anos', {p_anos: anos, p_linhas: linhas, p_origem: p.file, p_avisos: avisos});
  if (error) {
    btn.disabled = false; btn.textContent = 'Confirmar e substituir';
    $('u-res').innerHTML = `<div class="msg">Não foi possível salvar: ${esc(error.message)}</div>`; return;
  }
  let extra = '';
  if (p.parcelas && p.parcelas.length) {
    const pa = [...new Set(p.parcelas.map(x => x.ano))];
    const r2 = await sb.rpc('substituir_parcelas', {p_anos: pa, p_parcelas: p.parcelas});
    if (r2.error) extra = ` As parcelas para a conciliação não foram gravadas: ${esc(r2.error.message)}.`;
    else {
      extra = ` ${INT.format(r2.data)} parcelas gravadas para a conciliação.`;
      try { await loadConc(); const lim = new Date(); lim.setMonth(lim.getMonth() - 2); const desde = lim.toISOString().slice(0, 7);
        const ms = CONC.heads.map(h => h.mes).filter(m => m >= desde);
        if (ms.length) { const n = await recruzarMeses(ms); extra += ` Conciliação cruzada de novo: ${n} ${n === 1 ? 'mês' : 'meses'}.`; } }
      catch (e) { extra += ` Não consegui refazer a conciliação: ${esc(e.message || e)}.`; }
    }
  }
  st.pending = null;
  await loadAll();
  $('u-prev').innerHTML = `<div class="msg ok">Base atualizada: ${INT.format(data)} lançamentos de ${esc(anos.join(', '))} gravados. Toda a equipe já vê os novos números.${extra}</div>`;
}

// ---------- Supabase: leitura e login ----------
async function loadAll() {
  $('status').innerHTML = '<span class="dot off"></span><span>Carregando a base…</span>';
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const {data, error} = await sb.from('lancamentos').select('ano,mes,centro,categoria,descricao,valor,aberto,vencido,baixado').order('id').range(from, from + 999);
    if (error) { $('status').textContent = 'Erro ao ler a base: ' + error.message; return; }
    for (const x of data) rows.push([x.ano, x.centro, x.categoria, x.descricao, +x.valor, +x.aberto, +x.vencido, +x.baixado, x.mes]);
    if (data.length < 1000) break;
  }
  const {data: cg} = await sb.from('cargas').select('quando,origem,anos,n,avisos,por').order('quando', {ascending: false}).limit(20);
  history = cg || [];
  await loadConc();
  const h = history[0];
  setBase({meta: h ? {origem: h.origem, carregadoEm: h.quando, por: h.por, avisos: h.avisos} : {}, rows});
}
function showLogin(msg) {
  document.body.classList.add('anon');
  $('status').innerHTML = '';
  $('lg-msg').innerHTML = msg || '';
}
async function onSession(session) {
  if (!session) { me = {email: '', papel: null}; showLogin(); return; }
  me.email = session.user.email || '';
  const {data: papel} = await sb.rpc('papel_atual');
  me.papel = papel || null;
  if (!me.papel) { showLogin(`<div class="msg">O e-mail <b>${esc(me.email)}</b> entrou, mas ainda não está liberado. Peça a um editor para incluí-lo na lista de membros.</div><button class="btn" type="button" id="sair2">Sair</button>`); return; }
  document.body.classList.remove('anon');
  shared = true;
  await loadAll();
  takeInbox();
}
async function doLogin(kind) {
  const email = $('lg-email').value.trim(), pass = $('lg-pass').value;
  if (!email || pass.length < 6) { $('lg-msg').innerHTML = '<div class="msg">Informe o e-mail e uma senha com pelo menos 6 caracteres.</div>'; return; }
  $('lg-msg').innerHTML = '<div class="msg ok">Aguarde…</div>';
  const r = kind === 'up' ? await sb.auth.signUp({email, password: pass, options: {emailRedirectTo: location.origin + location.pathname}})
    : await sb.auth.signInWithPassword({email, password: pass});
  if (r.error) { $('lg-msg').innerHTML = `<div class="msg">${esc(r.error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos (ou o cadastro ainda não foi confirmado pelo e-mail).' : r.error.message)}</div>`; return; }
  if (kind === 'up' && !r.data.session) $('lg-msg').innerHTML = '<div class="msg ok">Cadastro feito. Abra o e-mail de confirmação que chegou, clique no link e depois entre aqui com a mesma senha.</div>';
}

// ---------- CONCILIAÇÃO BANCÁRIA ----------
const C = window.NABEMConc;
let PARC = null, CONC = {heads: [], itens: []};
const REVS = ['', 'Lançado no Conta Azul', 'Não precisa lançar', 'Em análise'];
const zst = {page: 0, prev: null};
const mesTxt = m => { const [y, mm] = String(m).split('-'); return `${MESES[+mm - 1] || mm}/${y}`; };
const dBR = d => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '';
const tagSit = s => `<span class="tag ${s === C.SIT.L ? 'ok' : C.PENDENTES.includes(s) ? 'n' : 'w'}">${esc(s)}</span>`;
async function loadParcelas(force) {
  if (PARC && !force) return PARC;
  const out = [];
  for (let from = 0; ; from += 1000) {
    const {data, error} = await sb.from('parcelas').select('id,ano,venc,pag,valor,pago,aberto,nome,doc,conta,descricao,categoria,centro,status').order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data); if (data.length < 1000) break;
  }
  return (PARC = out);
}
async function loadConc() {
  const {data: hs, error} = await sb.from('conciliacoes').select('*').order('mes', {ascending: false});
  if (error) { CONC = {heads: [], itens: [], erro: error.message}; return; }
  const its = [];
  for (let from = 0; ; from += 1000) {
    const {data, error: e2} = await sb.from('conciliacao_itens').select('*').order('mes', {ascending: false}).order('ordem').range(from, from + 999);
    if (e2) break; its.push(...data); if (data.length < 1000) break;
  }
  CONC = {heads: hs || [], itens: its.map(i => ({...i, valor: +i.valor, parcela_valor: i.parcela_valor == null ? null : +i.parcela_valor}))};
}
async function onExtrato(f) {
  const box = $('z-prev'); if (!f) return;
  if (!window.XLSX || !C) { box.innerHTML = '<div class="msg">O leitor de Excel ainda não carregou. Aguarde alguns segundos e tente de novo.</div>'; return; }
  box.innerHTML = `<div class="msg ok">Lendo ${esc(f.name)} e buscando as parcelas do Conta Azul…</div>`;
  try {
    const wb = XLSX.read(await f.arrayBuffer(), {type: 'array'});
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: true, defval: ''});
    const ext = C.lerExtrato(aoa, f.name);
    const parc = await loadParcelas(true);
    if (!parc.length) { box.innerHTML = '<div class="msg">Ainda não há parcelas do Conta Azul no aplicativo. Faça uma carga em <a href="#carregar">Carregar dados</a> pelo favorito NABEM ← Conta Azul (versão nova) e volte aqui.</div>'; return; }
    zst.prev = C.cruzar(ext, parc); zst.prev.arquivo = f.name; renderZPrev();
  } catch (e) { box.innerHTML = `<div class="msg">Não consegui ler o extrato: ${esc(e.message || e)}</div>`; }
}
function sitTable(itens) {
  const by = {}; for (const i of itens) { const k = i.tipo + '|' + i.situacao; const a = by[k] || (by[k] = {t: i.tipo, s: i.situacao, n: 0, v: 0}); a.n++; a.v += i.valor; }
  const ord = [C.SIT.N, C.SIT.Q, C.SIT.P, C.SIT.V, C.SIT.L, C.SIT.ALTO, C.SIT.LOTE];
  return `<table><thead><tr><th>Tipo</th><th>Situação</th><th class="num">Movimentos</th><th class="num">Valor</th></tr></thead><tbody>`
    + Object.values(by).sort((a, b) => b.t.localeCompare(a.t) || ord.indexOf(a.s) - ord.indexOf(b.s)).map(a => `<tr><td>${esc(a.t)}</td><td>${tagSit(a.s)}</td><td class="num">${INT.format(a.n)}</td><td class="num ${cls(a.v)}">${money(a.v)}</td></tr>`).join('')
    + '</tbody></table>';
}
function renderZPrev() {
  const p = zst.prev, ja = CONC.heads.find(h => h.mes === p.info.mes && h.banco === p.info.banco);
  $('z-prev').innerHTML = `<h3 style="margin:20px 0 6px;font-size:18px">Prévia: ${esc(mesTxt(p.info.mes))} · ${esc(p.info.banco)}</h3>`
    + `<p class="sub" style="margin:0 0 10px">${esc(p.arquivo)} · período ${esc(p.info.periodo)} · ${INT.format(p.itens.length)} movimentos · ${INT.format(PARC.length)} parcelas do Conta Azul</p>`
    + `<div class="scroll">${sitTable(p.itens)}</div>`
    + `<p class="note">${ja ? 'Este mês já tem conciliação salva: ela será atualizada, e as revisões e observações feitas continuam.' : 'Ao salvar, o mês fica guardado para toda a equipe.'}</p>`
    + `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><button class="btn pri" type="button" id="z-ok" ${me.papel === 'editor' ? '' : 'disabled'}>Salvar conciliação</button><button class="btn" type="button" id="z-no">Cancelar</button></div><div id="z-pres"></div>`
    + (me.papel === 'editor' ? '' : '<div class="msg">Seu acesso é de leitura: peça a um editor para salvar.</div>');
}
async function salvarConc(r, arquivo) {
  const {error} = await sb.rpc('salvar_conciliacao', {p_mes: r.info.mes, p_banco: r.info.banco, p_arquivo: arquivo || r.info.arquivo || '', p_periodo: r.info.periodo || '', p_resumo: r.resumo, p_itens: r.itens});
  if (error) throw new Error(error.message);
}
async function saveZPrev() {
  const p = zst.prev, b = $('z-ok'); b.disabled = true; b.textContent = 'Salvando…';
  try { await salvarConc(p, p.arquivo); } catch (e) { b.disabled = false; b.textContent = 'Salvar conciliação'; $('z-pres').innerHTML = `<div class="msg">Não foi possível salvar: ${esc(e.message)}</div>`; return; }
  zst.prev = null; await loadConc();
  $('z-mes').value = p.info.mes; zst.page = 0;
  $('z-prev').innerHTML = `<div class="msg ok">Conciliação de ${esc(mesTxt(p.info.mes))} salva com ${INT.format(p.itens.length)} movimentos.</div>`;
  renderConc();
}
// Refaz o cruzamento dos meses salvos com as parcelas atuais do Conta Azul (mantém revisões)
async function recruzarMeses(meses) {
  const parc = await loadParcelas(true); let n = 0;
  for (const h of CONC.heads.filter(h => !meses || meses.includes(h.mes))) {
    const its = CONC.itens.filter(i => i.mes === h.mes && i.banco === h.banco);
    if (!its.length) continue;
    await salvarConc(C.recruzar(its, {mes: h.mes, banco: h.banco, periodo: h.periodo, arquivo: h.arquivo}, parc), h.arquivo); n++;
  }
  await loadConc(); return n;
}
const pendente = i => C.PENDENTES.includes(i.situacao) && !['Lançado no Conta Azul', 'Não precisa lançar'].includes(i.revisao);
function zRows() {
  const mes = $('z-mes').value, tipo = $('z-tipo').value, sit = $('z-sit').value, rev = $('z-rev').value, q = C.norm($('z-q').value);
  return CONC.itens.filter(i => (!mes || mes === 'Todos' || i.mes === mes)
    && (tipo === 'Todas' || i.tipo === (tipo === 'Saídas' ? 'Saída' : 'Entrada'))
    && (sit === 'Todas' || (sit === 'Pendentes' ? pendente(i) : i.situacao === sit))
    && (rev === 'Todas' || (rev === 'Sem revisão' ? !i.revisao : i.revisao === rev))
    && (!q || C.norm(i.nome + ' ' + i.historico + ' ' + i.parcela + ' ' + i.obs + ' ' + N2.format(Math.abs(i.valor))).includes(q)));
}
function renderConc() {
  const ms = [...new Set(CONC.heads.map(h => h.mes))].sort().reverse();
  opts($('z-mes'), ms, $('z-mes').value || ms[0], 'Todos');
  for (const o of $('z-mes').options) if (o.value !== 'Todos') { const v = o.value; o.value = v; o.textContent = mesTxt(v); }
  if (!$('z-sit').options.length) { opts($('z-sit'), Object.values(C.SIT), 'Pendentes', 'Pendentes'); $('z-sit').insertAdjacentHTML('beforeend', '<option>Todas</option>'); $('z-sit').value = 'Pendentes'; }
  if (!$('z-rev').options.length) opts($('z-rev'), ['Sem revisão', ...REVS.slice(1)], 'Todas', 'Todas');
  if (CONC.erro) { $('z-sub').textContent = 'Erro ao ler as conciliações: ' + CONC.erro; return; }
  if (!CONC.heads.length) { $('z-sub').textContent = 'Nenhuma conciliação salva ainda. Envie o extrato do mês acima.'; $('z-k').innerHTML = ''; $('z-tab').innerHTML = ''; $('z-pg').innerHTML = ''; $('z-res').innerHTML = ''; return; }
  const mes = $('z-mes').value, base = CONC.itens.filter(i => mes === 'Todos' || i.mes === mes), hs = CONC.heads.filter(h => mes === 'Todos' || h.mes === mes);
  $('z-sub').innerHTML = hs.map(h => `<b>${esc(mesTxt(h.mes))}</b> · ${esc(h.banco)} · ${esc(h.arquivo)} · cruzado em ${esc(dateBR(h.atualizado_em))}`).join('<br>');
  const sai = base.filter(i => i.tipo === 'Saída'), pend = sai.filter(pendente), lan = sai.filter(i => i.situacao === C.SIT.L), conf = sai.filter(i => i.situacao === C.SIT.V && !i.revisao);
  const alto = base.filter(i => i.situacao === C.SIT.ALTO && pendente(i));
  $('z-k').innerHTML = kpi('Saídas pendentes de lançar', INT.format(pend.length), money(sum(pend, 'valor')), pend.length ? 'neg' : '')
    + kpi('Saídas para conferir', INT.format(conf.length), money(sum(conf, 'valor')))
    + kpi('Saídas já lançadas', INT.format(lan.length), money(sum(lan, 'valor')))
    + kpi('Entradas altas sem lançamento', INT.format(alto.length), money(sum(alto, 'valor')), alto.length ? 'neg' : '');
  const rs = zRows().sort((a, b) => b.mes.localeCompare(a.mes) || a.ordem - b.ordem), PG = 100, pages = Math.max(1, Math.ceil(rs.length / PG));
  zst.page = Math.min(zst.page, pages - 1);
  const ed = me.papel === 'editor';
  $('z-tab').innerHTML = `<thead><tr><th>Data</th><th>Favorecido / histórico</th><th class="num">Valor</th><th>Situação</th><th>Parecido no Conta Azul</th><th>Revisão</th><th>Observação</th></tr></thead><tbody>`
    + rs.slice(zst.page * PG, zst.page * PG + PG).map(i => `<tr data-ch="${esc(i.chave)}"><td data-l="Data">${dBR(i.data)}</td>`
      + `<td class="fav" data-l="Favorecido">${esc(i.nome || i.historico)}<br><span class="mut" style="font-size:12px">${esc(i.nome ? i.historico : '')}${i.nome ? ' · ' : ''}${esc(i.grupo)}</span></td>`
      + `<td class="num ${cls(i.valor)}" data-l="Valor">${money(i.valor)}</td><td data-l="Situação">${tagSit(i.situacao)}</td>`
      + `<td class="ca" data-l="Conta Azul">${i.parcela ? `${esc(i.parcela)}<br>${money(i.parcela_valor)} · ${dBR(i.parcela_data)}` : ''}</td>`
      + `<td data-l="Revisão">${ed ? `<select data-f="rev" aria-label="Revisão">${REVS.map(r => `<option value="${esc(r)}"${r === i.revisao ? ' selected' : ''}>${esc(r || '—')}</option>`).join('')}</select>` : esc(i.revisao)}</td>`
      + `<td data-l="Observação">${ed ? `<input data-f="obs" value="${esc(i.obs)}" aria-label="Observação" placeholder="Anotação">` : esc(i.obs)}</td></tr>`).join('')
    + (rs.length ? `<tr class="tot"><td colspan="2">${INT.format(rs.length)} movimentos</td><td class="num ${cls(sum(rs, 'valor'))}">${money(sum(rs, 'valor'))}</td><td colspan="4"></td></tr>` : '<tr><td colspan="7" class="mut">Nenhum movimento com estes filtros.</td></tr>') + '</tbody>';
  $('z-pg').innerHTML = pages > 1 ? `<button class="btn" data-pg="-1" ${zst.page ? '' : 'disabled'}>Anterior</button><span>Página ${zst.page + 1} de ${pages}</span><button class="btn" data-pg="1" ${zst.page < pages - 1 ? '' : 'disabled'}>Próxima</button>` : '';
  // entradas: lotes do Conta Azul × grupos do extrato
  const hm = hs.filter(h => h.resumo && h.resumo.grupos);
  $('z-res').innerHTML = hm.map(h => `<h3 style="font-size:18px;margin:0 0 8px">Entradas de ${esc(mesTxt(h.mes))}: extrato × lotes no Conta Azul</h3><div class="cols"><div class="scroll"><table><thead><tr><th>No extrato, por tipo</th><th class="num">Mov.</th><th class="num">Valor</th></tr></thead><tbody>`
    + h.resumo.grupos.map(g => `<tr><td>${esc(g.grupo)}</td><td class="num">${INT.format(g.n)}</td><td class="num">${money(g.v)}</td></tr>`).join('')
    + `<tr class="tot"><td>Total</td><td class="num">${INT.format(h.resumo.grupos.reduce((s, g) => s + g.n, 0))}</td><td class="num">${money(h.resumo.grupos.reduce((s, g) => s + g.v, 0))}</td></tr></tbody></table></div>`
    + `<div class="scroll"><table><thead><tr><th>No Conta Azul, receitas do mês (por categoria)</th><th class="num">Parc.</th><th class="num">Valor</th></tr></thead><tbody>`
    + (h.resumo.lotes || []).map(g => `<tr><td>${esc(g.categoria)}</td><td class="num">${INT.format(g.n)}</td><td class="num">${money(g.v)}</td></tr>`).join('')
    + `<tr class="tot"><td>Total</td><td class="num">${INT.format((h.resumo.lotes || []).reduce((s, g) => s + g.n, 0))}</td><td class="num">${money((h.resumo.lotes || []).reduce((s, g) => s + g.v, 0))}</td></tr></tbody></table></div></div>`).join('<div style="height:28px"></div>');
}
function zXls() {
  if (!window.XLSX) return;
  // o Excel leva todos os movimentos do(s) mês(es) escolhido(s), com filtro em cada coluna
  const mes = $('z-mes').value;
  const rs = CONC.itens.filter(i => !mes || mes === 'Todos' || i.mes === mes).sort((a, b) => a.mes.localeCompare(b.mes) || a.ordem - b.ordem);
  const linha = i => ({'Mês': mesTxt(i.mes), 'Data': dBR(i.data), 'Tipo': i.tipo, 'Grupo': i.grupo, 'Favorecido': i.nome, 'Histórico': i.historico, 'CPF/CNPJ': i.doc,
    'Valor': i.valor, 'Situação': i.situacao, 'Parecido no Conta Azul': i.parcela, 'Valor no Conta Azul': i.parcela_valor, 'Data no Conta Azul': dBR(i.parcela_data),
    'Revisão': i.revisao, 'Observação': i.obs, 'Banco': i.banco});
  const wb = XLSX.utils.book_new();
  const add = (nome, dados, larg) => {
    const ws = XLSX.utils.json_to_sheet(dados.length ? dados : [{'': 'Nenhum movimento'}]);
    if (dados.length) { ws['!autofilter'] = {ref: ws['!ref']}; ws['!cols'] = Object.keys(dados[0]).map(k => ({wch: larg[k] || 14}));
      const r = XLSX.utils.decode_range(ws['!ref']);
      for (let c = r.s.c; c <= r.e.c; c++) { const h = XLSX.utils.encode_cell({r: 0, c}); if (/^Valor/.test(ws[h]?.v)) for (let y = 1; y <= r.e.r; y++) { const a = ws[XLSX.utils.encode_cell({r: y, c})]; if (a && a.t === 'n') a.z = '#,##0.00;[Red]-#,##0.00'; } } }
    XLSX.utils.book_append_sheet(wb, ws, nome);
  };
  const L = {'Favorecido': 34, 'Histórico': 28, 'Situação': 38, 'Parecido no Conta Azul': 48, 'Observação': 30, 'Grupo': 24, 'Banco': 26, 'Revisão': 22, 'Mês': 10, 'Data': 11, 'Tipo': 9};
  const res = {}; for (const i of rs) { const k = [i.mes, i.tipo, i.situacao].join('|'); const a = res[k] || (res[k] = {'Mês': mesTxt(i.mes), 'Tipo': i.tipo, 'Situação': i.situacao, 'Movimentos': 0, 'Valor': 0, 'Pendentes após revisão': 0}); a.Movimentos++; a.Valor = Math.round((a.Valor + i.valor) * 100) / 100; if (pendente(i)) a['Pendentes após revisão']++; }
  add('Resumo', Object.values(res), {'Situação': 40, 'Mês': 10, 'Pendentes após revisão': 22});
  add('Saídas', rs.filter(i => i.tipo === 'Saída').map(linha), L);
  add('Entradas', rs.filter(i => i.tipo === 'Entrada').map(linha), L);
  const lot = []; for (const h of CONC.heads.filter(h => rs.some(i => i.mes === h.mes))) for (const g of (h.resumo?.lotes || [])) lot.push({'Mês': mesTxt(h.mes), 'Categoria no Conta Azul': g.categoria, 'Parcelas': g.n, 'Valor': g.v});
  add('Lotes no Conta Azul', lot, {'Categoria no Conta Azul': 44});
  const ms = [...new Set(rs.map(i => i.mes))];
  XLSX.writeFile(wb, `Conciliacao bancaria NABEM ${ms.length === 1 ? mesTxt(ms[0]).replace('/', ' ') : 'todos os meses'}.xlsx`);
}
async function revisar(tr, campo, valor) {
  const i = CONC.itens.find(x => x.chave === tr.dataset.ch); if (!i) return;
  const novo = {revisao: campo === 'rev' ? valor : i.revisao, obs: campo === 'obs' ? valor : i.obs};
  const {error} = await sb.rpc('revisar_item', {p_chave: i.chave, p_revisao: novo.revisao, p_obs: novo.obs});
  if (error) { $('z-msg').innerHTML = `<div class="msg">Não foi possível gravar a revisão: ${esc(error.message)}</div>`; return; }
  Object.assign(i, novo); $('z-msg').innerHTML = '';
  if (campo === 'rev') renderConc();
}
$('z-file').addEventListener('change', e => { onExtrato(e.target.files[0]); e.target.value = ''; });
{ const d = $('z-drop'); d.addEventListener('dragover', e => { e.preventDefault(); d.classList.add('over'); }); d.addEventListener('dragleave', () => d.classList.remove('over'));
  d.addEventListener('drop', e => { e.preventDefault(); d.classList.remove('over'); onExtrato(e.dataTransfer.files[0]); }); }
$('z-prev').addEventListener('click', e => { if (e.target.id === 'z-ok') saveZPrev(); if (e.target.id === 'z-no') { zst.prev = null; $('z-prev').innerHTML = ''; } });
for (const id of ['z-mes', 'z-tipo', 'z-sit', 'z-rev']) $(id).addEventListener('change', () => { zst.page = 0; renderConc(); });
let zT; $('z-q').addEventListener('input', () => { clearTimeout(zT); zT = setTimeout(() => { zst.page = 0; renderConc(); }, 200); });
$('z-pg').addEventListener('click', e => { const d = +e.target.closest('[data-pg]')?.dataset.pg; if (!d) return; zst.page += d; renderConc(); $('z-tab').scrollIntoView({block: 'start'}); });
$('z-tab').addEventListener('change', e => { const f = e.target.dataset.f, tr = e.target.closest('tr'); if (f && tr) revisar(tr, f, e.target.value); });
$('z-xls').addEventListener('click', zXls);
$('z-re').addEventListener('click', async () => {
  const b = $('z-re'); if (me.papel !== 'editor') { $('z-msg').innerHTML = '<div class="msg">Só editores podem refazer o cruzamento.</div>'; return; }
  b.disabled = true; b.textContent = 'Cruzando…';
  try { const mes = $('z-mes').value; const n = await recruzarMeses(mes === 'Todos' ? null : [mes]); $('z-msg').innerHTML = `<div class="msg ok">${n} ${n === 1 ? 'mês cruzado' : 'meses cruzados'} de novo com as parcelas atuais do Conta Azul. As revisões foram mantidas.</div>`; renderConc(); }
  catch (e) { $('z-msg').innerHTML = `<div class="msg">Não foi possível cruzar: ${esc(e.message || e)}</div>`; }
  b.disabled = false; b.textContent = 'Cruzar de novo';
});

// ---------- navegação e eventos ----------
const VIEWS = ['painel', 'comparativo', 'relatorio', 'mensal', 'lancamentos', 'conciliacao', 'carregar'];
const curView = () => VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'painel';
function render() {
  const v = curView();
  for (const n of VIEWS) $('v-' + n).hidden = n !== v;
  for (const a of $('nav').querySelectorAll('a')) { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (!R.length && v !== 'carregar' && v !== 'conciliacao') return;
  ({painel: renderPainel, comparativo: renderComp, relatorio: renderRel, mensal: renderMensal, lancamentos: renderLanc, conciliacao: renderConc, carregar: renderBase})[v]();
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
for (const id of ['p-ano', 'p-cc']) $(id).addEventListener('change', renderPainel);
for (const id of ['c-a', 'c-b']) $(id).addEventListener('change', renderComp);
for (const id of ['r-ano', 'r-cc']) $(id).addEventListener('change', () => { st.open.clear(); renderRel(); });
for (const id of ['l-ano', 'l-cc', 'l-nat']) $(id).addEventListener('change', () => { st.lPage = 0; renderLanc(); });
let qT; $('l-q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { st.lPage = 0; renderLanc(); }, 200); });
$('c-cc').addEventListener('click', e => { const k = e.target.closest('th')?.dataset.k; if (!k) return; st.cSort = {k, d: st.cSort.k === k ? -st.cSort.d : (k === 'cc' ? 1 : -1)}; renderComp(); });
$('l-tab').addEventListener('click', e => { const k = e.target.closest('th')?.dataset.k; if (!k) return; st.lSort = {k, d: st.lSort.k === k ? -st.lSort.d : 1}; renderLanc(); });
$('l-pg').addEventListener('click', e => { const d = +e.target.closest('[data-pg]')?.dataset.pg; if (!d) return; st.lPage += d; renderLanc(); $('l-tab').scrollIntoView({block: 'start'}); });
const toggleCat = tr => { const c = tr.dataset.cat; st.open.has(c) ? st.open.delete(c) : st.open.add(c); renderRel(); };
$('r-det').addEventListener('click', e => { const tr = e.target.closest('tr.cat'); if (tr) toggleCat(tr); });
$('r-det').addEventListener('keydown', e => { const tr = e.target.closest('tr.cat'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleCat(tr); } });
async function copy(btn, txt) { const old = btn.textContent;
  try { await navigator.clipboard.writeText(txt); btn.textContent = 'Copiado ✓'; } catch { btn.textContent = 'Não foi possível copiar'; }
  setTimeout(() => btn.textContent = old, 1800); }
function save(btn, name, txt) { const old = btn.textContent;
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + txt], {type: 'text/csv;charset=utf-8'})); a.download = name + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); btn.textContent = 'Baixado ✓'; } catch { btn.textContent = 'Não foi possível baixar'; }
  setTimeout(() => btn.textContent = old, 1800); }
$('r-copy').addEventListener('click', () => copy($('r-copy'), relTable('\t').txt));
$('r-csv').addEventListener('click', () => { const t = relTable(';'); save($('r-csv'), t.name, t.txt); });
$('l-copy').addEventListener('click', () => copy($('l-copy'), lTable('\t')));
$('l-csv').addEventListener('click', () => save($('l-csv'), 'Lancamentos NABEM', lTable(';')));
$('u-paste').addEventListener('paste', e => { e.preventDefault(); const t = e.clipboardData.getData('text'); $('u-paste').value = ''; onPaste(t); });
$('u-paste').addEventListener('input', e => { const t = e.target.value; if (t.length > 20) { e.target.value = ''; onPaste(t); } });
$('u-bm').addEventListener('click', e => { e.preventDefault(); const n = $('u-bm').nextElementSibling; n.textContent = 'Arraste o botão para a barra de favoritos'; setTimeout(() => n.textContent = 'Copiar código', 2500); });
$('u-bmc').addEventListener('click', () => bmCode ? copy($('u-bmc'), bmCode) : null);
const drop = $('u-drop');
$('u-file').addEventListener('change', e => { onFile(e.target.files[0]); e.target.value = ''; });
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); onFile(e.dataTransfer.files[0]); });
$('u-prev').addEventListener('change', e => { const s = e.target.closest('[data-blk]'); if (!s) return; st.pending.blocks[+s.dataset.blk].ySel = s.value ? +s.value : null; renderPreview(); });
$('u-prev').addEventListener('click', e => { if (e.target.id === 'u-ok') applyPending(); if (e.target.id === 'u-no') { st.pending = null; $('u-prev').innerHTML = ''; } });

// barras clicáveis do Painel → detalhe
for (const id of ['p-cc-bars', 'p-desp', 'p-rec']) {
  $(id).addEventListener('click', e => { const b = e.target.closest('.br.clk'); if (b) openDet(b.dataset.kind, b.dataset.key); });
  $(id).addEventListener('keydown', e => { const b = e.target.closest('.br.clk'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDet(b.dataset.kind, b.dataset.key); } });
}
$('dt-x').addEventListener('click', () => $('dt').close());
$('dt').addEventListener('click', e => { if (e.target === $('dt')) $('dt').close(); });
$('dt-copy').addEventListener('click', () => copy($('dt-copy'), detTable('\t')));
$('dt-csv').addEventListener('click', () => save($('dt-csv'), `Lancamentos ${detInfo.titulo} ${detInfo.y}`.replace(/[^\p{L}\p{N} ._-]/gu, ''), detTable(';')));
$('dt-mes').addEventListener('click', () => { $('dt').close(); $('m-ano').value = String(detInfo.y); $('m-cc').value = detInfo.kind === 'cc' ? detInfo.key : detInfo.cc;
  st.mOpen = new Set(detInfo.kind === 'des' ? [detInfo.key] : []); location.hash = 'mensal'; });
$('r-print').addEventListener('click', () => window.print());
for (const id of ['m-ano', 'm-cc']) $(id).addEventListener('change', () => { st.mOpen.clear(); renderMensal(); });
const toggleM = tr => { const c = tr.dataset.cat; st.mOpen.has(c) ? st.mOpen.delete(c) : st.mOpen.add(c); renderMensal(); };
$('m-det').addEventListener('click', e => { const tr = e.target.closest('tr.cat'); if (tr) toggleM(tr); });
$('m-det').addEventListener('keydown', e => { const tr = e.target.closest('tr.cat'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleM(tr); } });
$('m-all').addEventListener('click', () => { const D = mData(); const all = D.list.every(g => st.mOpen.has(g.cat)); st.mOpen = new Set(all ? [] : D.list.map(g => g.cat)); $('m-all').textContent = all ? 'Expandir tudo' : 'Recolher tudo'; renderMensal(); });
$('m-copy').addEventListener('click', () => copy($('m-copy'), mTable('\t').txt));
$('m-csv').addEventListener('click', () => { const t = mTable(';'); save($('m-csv'), t.name, t.txt); });
$('m-print').addEventListener('click', () => window.print());
$('m-ca').addEventListener('click', () => { window.open('https://pro.contaazul.com/', 'contaazul'); $('m-ca-msg').hidden = false; });

// Recebe os dados enviados pelo favorito "NABEM ← Conta Azul" (janela do Conta Azul)
let inbox = null, lastTxt = '';
function takeInbox() {
  if (!inbox || !me.papel) return;
  const t = inbox; inbox = null;
  if (t === lastTxt) return; lastTxt = t;
  location.hash = 'carregar'; render(); onPaste(t);
}
addEventListener('message', ev => {
  if (!/^https:\/\/([a-z0-9-]+\.)*contaazul\.com$/.test(ev.origin) || !ev.data || ev.data.t !== 'nabem-payload' || typeof ev.data.txt !== 'string') return;
  try { ev.source.postMessage({t: 'nabem-ok'}, ev.origin); } catch {}
  inbox = ev.data.txt; takeInbox();
});
try { if (window.opener) window.opener.postMessage({t: 'nabem-ready'}, 'https://pro.contaazul.com'); } catch {}
$('lg-in').addEventListener('click', () => doLogin('in'));
$('lg-up').addEventListener('click', () => doLogin('up'));
$('lg-form').addEventListener('submit', e => { e.preventDefault(); doLogin('in'); });
document.addEventListener('click', e => { if (e.target.id === 'sair' || e.target.id === 'sair2') sb.auth.signOut(); });

// ---------- início ----------
render();
let lastUser;
sb.auth.onAuthStateChange((ev, session) => { const u = session?.user?.id || null; if (u === lastUser && ev !== 'SIGNED_OUT') return; lastUser = u; setTimeout(() => onSession(session), 0); });
}
