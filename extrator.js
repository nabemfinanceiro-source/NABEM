(async () => {
  // NABEM Financeiro — extrator do Conta Azul (versão 3: separa por mês de vencimento, inclui as parcelas para a conciliação e envia direto ao aplicativo)
  const APP = 'https://nabemfinanceiro-source.github.io/NABEM/';
  const APP_ORIGIN = 'https://nabemfinanceiro-source.github.io';
  const S = 'https://services.contaazul.com/contaazul-reports/v1/reports/generation/';
  const RID = '95b3d783-7df5-44e1-8002-821a310ef025';
  const old = document.getElementById('nabem-x'); if (old) old.remove();
  const box = document.createElement('div'); box.id = 'nabem-x';
  box.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;width:380px;background:#fff;color:#10201c;border:2px solid #00463c;border-radius:12px;padding:16px;font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25)';
  const bs = 'width:100%;min-height:44px;border-radius:10px;font-weight:600;font-size:16px;cursor:pointer;margin-top:8px';
  box.innerHTML = '<b style="font-size:17px">NABEM Financeiro</b><div id="nabem-s" style="margin:8px 0">Preparando…</div>'
    + '<button id="nabem-e" style="display:none;' + bs + ';border:0;background:#00463c;color:#fff">Enviar para o NABEM Financeiro</button>'
    + '<button id="nabem-b" style="display:none;' + bs + ';border:1px solid #00463c;background:#fff;color:#00463c">Copiar dados</button>'
    + '<button id="nabem-c" style="' + bs + ';min-height:36px;border:1px solid #ccc;background:#fff;font-weight:400">Fechar</button>';
  document.body.appendChild(box);
  const say = t => { document.getElementById('nabem-s').textContent = t; };
  document.getElementById('nabem-c').onclick = () => box.remove();
  if (!/contaazul\.com$/.test(location.hostname)) { say('Abra o Conta Azul (pro.contaazul.com), entre na sua conta e clique de novo.'); return; }
  const parse = t => { const rows = []; let r = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) { const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; } else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; } else if (c !== '\r') f += c; }
    if (f || r.length) { r.push(f); rows.push(r); } return rows; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const get = async u => { const r = await fetch(u, {credentials: 'include', headers: {Accept: 'application/json'}});
    if (r.status === 401 || r.status === 403) throw new Error('sessão do Conta Azul expirada: entre de novo'); if (!r.ok) throw new Error('Conta Azul respondeu ' + r.status); return r.json(); };
  const sp = s => String(s || '').replace(/\s+/g, ' ').trim();
  const Y = new Date().getFullYear(), anos = {}, tot = {}, parcelas = {};
  try {
    for (const y of [Y - 1, Y]) {
      say('Gerando o relatório de ' + y + ' no Conta Azul…');
      const g = await get(S + 'finance_nexus/' + RID + '?date_filter_type=dueDate&date_from=' + y + '-01-01&date_to=' + y + '-12-31');
      let res = null;
      for (let i = 0; i < 80; i++) { await sleep(1500); res = await get(S + 'result/' + g.processId);
        if (res.url) break; if (/ERROR|FAIL/i.test(res.status)) throw new Error('o Conta Azul não conseguiu gerar o relatório de ' + y); }
      if (!res || !res.url) throw new Error('o relatório de ' + y + ' demorou demais');
      say('Lendo os lançamentos de ' + y + '…');
      const R = parse(await (await fetch(res.url)).text()), H = R[0], ix = n => H.indexOf(n);
      const need = ['costCenterName', 'categoryName', 'installmentDescription', 'dueDate', 'installmentValue', 'installmentUnpaidValue', 'pastDueValue', 'installmentTotalPaidValue'];
      if (need.some(n => ix(n) < 0)) throw new Error('o formato do relatório mudou (colunas não encontradas)');
      const m = new Map();
      for (const x of R.slice(1)) { if (x.length !== H.length) continue;
        const cc = sp(x[ix('costCenterName')]), cat = sp(x[ix('categoryName')]), d = String(x[ix('installmentDescription')] || '').trim();
        const mm = /^\d{4}-(\d{2})/.exec(x[ix('dueDate')] || ''); const mes = mm ? +mm[1] : null;
        const k = cc + '|~|' + cat + '|~|' + d + '|~|' + mes; let a = m.get(k); if (!a) { a = [cc, cat, d, 0, 0, 0, 0, mes]; m.set(k, a); }
        a[3] += +x[ix('installmentValue')] || 0; a[4] += +x[ix('installmentUnpaidValue')] || 0; a[5] += +x[ix('pastDueValue')] || 0; a[6] += +x[ix('installmentTotalPaidValue')] || 0; }
      // parcelas, uma por installmentId (o rateio entre centros de custo vem em linhas separadas)
      const pm = new Map(), c = n => ix(n), d10 = v => /^\d{4}-\d{2}-\d{2}/.test(v || '') ? v.slice(0, 10) : '';
      if (c('installmentId') >= 0) for (const x of R.slice(1)) { if (x.length !== H.length) continue;
        const id = x[c('installmentId')]; if (!id) continue; let a = pm.get(id);
        if (!a) { a = [id, d10(x[c('dueDate')]), d10(x[c('acquittanceDate')]), 0, 0, 0, sp(x[c('negotiatorName')]), sp(x[c('negotiatorDocument')]),
          sp(x[c('installmentFinancialAccountName')]), sp(x[c('installmentDescription')]), sp(x[c('categoryName')]), sp(x[c('costCenterName')]), sp(x[c('installmentStatus')])]; pm.set(id, a); }
        else if (a[11].indexOf(sp(x[c('costCenterName')])) < 0) a[11] += ' / ' + sp(x[c('costCenterName')]);
        a[3] += +x[c('installmentValue')] || 0; a[4] += +x[c('installmentTotalPaidValue')] || 0; a[5] += +x[c('installmentUnpaidValue')] || 0; }
      parcelas[y] = [...pm.values()].map(a => { for (const i of [3, 4, 5]) a[i] = Math.round(a[i] * 100) / 100; return a; });
      const rows = [...m.values()].map(a => [a[0], a[1], a[2], ...a.slice(3, 7).map(v => Math.round(v * 100) / 100), a[7]])
        .sort((p, q) => p[0].localeCompare(q[0], 'pt-BR') || p[1].localeCompare(q[1], 'pt-BR') || p[2].localeCompare(q[2], 'pt-BR') || (p[7] || 0) - (q[7] || 0));
      anos[y] = rows; tot[y] = {n: rows.length, v: Math.round(rows.reduce((s, r) => s + r[3], 0) * 100) / 100};
    }
  } catch (e) { say('Não foi possível concluir: ' + (e.message || e)); return; }
  const txt = 'NABEM-CONTAAZUL:' + JSON.stringify({versao: 3, geradoEm: new Date().toISOString(), relatorio: 'Análise por centros de custo, por vencimento, mês a mês', anos, totais: tot, parcelas});
  window.__nabemPayload = txt;
  const fmt = v => v.toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  say('Pronto. ' + Object.keys(tot).map(y => y + ': ' + tot[y].n + ' linhas, ' + fmt(tot[y].v)).join(' · ') + '.');
  const e = document.getElementById('nabem-e'), b = document.getElementById('nabem-b');
  e.style.display = 'block'; b.style.display = 'block';
  e.onclick = () => {
    let w = null;
    try { if (window.opener && !window.opener.closed) { window.opener.postMessage({t: 'nabem-payload', txt}, APP_ORIGIN); w = window.opener; } } catch {}
    if (!w) {
      w = window.open(APP + '#carregar', 'nabem-financeiro');
      if (!w) { say('O navegador bloqueou a janela do aplicativo. Use Copiar dados e cole (Ctrl+V) em Carregar dados.'); return; }
      let n = 0; const it = setInterval(() => { try { w.postMessage({t: 'nabem-payload', txt}, APP_ORIGIN); } catch {} if (++n > 40) clearInterval(it); }, 1500);
      window.addEventListener('message', ev => { if (ev.origin !== APP_ORIGIN || !ev.data) return;
        if (ev.data.t === 'nabem-ready') w.postMessage({t: 'nabem-payload', txt}, APP_ORIGIN);
        if (ev.data.t === 'nabem-ok') clearInterval(it); });
    }
    window.addEventListener('message', ev => { if (ev.origin === APP_ORIGIN && ev.data && ev.data.t === 'nabem-ok') say('Enviado ✓ Confira a prévia no NABEM Financeiro e clique em Confirmar.'); });
    e.textContent = 'Enviando…';
    setTimeout(() => { e.textContent = 'Enviar de novo'; }, 4000);
  };
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(txt); }
    catch { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    b.textContent = 'Copiado ✓ Agora cole no NABEM Financeiro';
  };
})();
