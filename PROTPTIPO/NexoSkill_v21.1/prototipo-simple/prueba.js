// Recorrido de prueba. Con el prototipo abierto desde un servidor local, carga este archivo y ejecuta: await recorre()
window.recorre = async () => {
  const errs = [], over = [], venta = new Set(), R = {};
  let cur = '', n = 0;
  const h = e => errs.push(cur + ': ' + (e.message || e.reason));
  addEventListener('error', h); addEventListener('unhandledrejection', h);
  const w = ms => new Promise(r => setTimeout(r, ms));
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const revisa = async () => {
    await w(12); n++;
    if (document.documentElement.scrollWidth > innerWidth + 1) over.push(cur + ' ' + document.documentElement.scrollWidth);
    const t = $('#app').innerText + ' ' + $('#mesa').innerText + ' ' + $('#dlg').innerText;
    const m = t.match(/.{0,30}(undefined|NaN|\[object).{0,20}/); if (m) errs.push(cur + ': ' + m[0]);
    const v = t.match(/.{0,25}(S\/ |Yape|SUNAT|cupón|Comprar|crédito|Prospecto|Desbloquear|Capacita360).{0,25}/i);
    if (v) venta.add(cur + ': ' + v[0].replace(/\n/g, ' '));
  };
  const rol = v => { const s = $('#vw'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };
  const cierra = () => { if ($('#dlg').open) $('#dlg').close(); const o = $('#mesa [data-a="out"],#mesa [data-a="lm_x"],#mesa .x'); if (o) o.click(); };
  const toca = a => { const b = $(`[data-a="${a}"]`); if (!b) { errs.push(cur + ': falta ' + a); return; } b.click(); };
  const partes = (window.PARTES_ || 'roles,tipos').split(',');
  if (partes.includes('roles')) for (const v of (window.ROL_ || 'est,doc,ins').split(',')) {
    cur = v; rol(v); await revisa();
    const T = [...new Set($$('#side [data-a^="tab|"]').map(b => b.dataset.a))]; R[v] = T.length;
    for (const t of T) { cur = v + '/' + t; toca(t); await revisa(); }
    const ct = v === 'est' ? 'tab|cursos' : 'tab|dcursos'; toca(ct); await w(12);
    const C = [...new Set($$('#app [data-a^="lm_c|"]').map(b => b.dataset.a))]; R[v + ' cursos'] = C.length;
    for (const c of C) {
      toca(ct); await w(8); cur = v + '/' + c; toca(c); await revisa();
      const P = [...new Set($$('.cun button').map(b => b.dataset.a).filter(Boolean))]; R[v + '/' + c] = P.length;
      for (const p of P) { cur = v + '/' + c + '/' + p; toca(p); await revisa(); }
      if (v !== 'est') continue;
      toca(P[0]); await w(8);
      const I = [...new Set($$('#app [data-a^="lm_it|"]').map(b => b.dataset.a))]; R[c + ' elementos'] = I.length;
      for (const i of I) {
        cur = v + '/' + c + '/' + i; rol('est'); toca(ct); await w(5); toca(c); await w(5); toca(P[0]); await w(5);
        const b = $(`[data-a="${i}"]`); if (!b) { errs.push(cur + ': falta'); continue; }
        b.click(); await revisa(); cierra(); await w(8);
      }
    }
  }
  if (partes.includes('tipos')) {
    rol('doc'); toca('tab|tipos'); await w(10);
    const K = $$('[data-a^="tp|"]').map(b => b.dataset.a), Y = [...new Set($$('[data-a^="ty|"]').map(b => b.dataset.a))];
    R.tipos = K.length; R.formularios = Y.length;
    for (const k of K) {
      cur = 'probar ' + k; toca(k); await revisa(); if ($('#mesa').innerText.trim().length < 20) errs.push(cur + ': vacío');
      cierra(); await w(8); rol('doc'); toca('tab|tipos'); await w(5);
    }
    for (const y of Y) { cur = 'crear ' + y; toca('tab|tipos'); await w(5); toca(y); await revisa(); if (!$('#cp')) errs.push(cur + ': sin formulario'); }
  }
  removeEventListener('error', h);
  return JSON.stringify({ ancho: innerWidth, pantallas: n, R, errs, over, venta: [...venta] }, null, 1);
};
