/* StillWatch: one-page dashboard. Data: window.SW (built by src/stillwatch.py). No external libraries. */
(function () {
  const D = window.SW, S11 = D.S11, OPS = D.OPS, A = D.anomalies, H = D.header;
  const C = { ink: '#1E2A36', mut: '#5A6673', line: '#D5DBE1', grey: '#AAB4BE', red: '#C8414B', leak: '#8E7CC3',
    pu: '#1F4E79', up: '#E07A3F', dn: '#2F72B8', dist: '#F2C14E', yes: '#1F8A7A', partly: '#A8DCD3', no: '#3D4852',
    spikes: '#8E7CC3', back: '#1F7A6F', bg: '#EEF1F4', sel: '#E2EBF5' };
  const st = { key: D.default.key, s: D.default.s, op: null, aView: 'time', cView: 'win', focus: 'B', showNA: false,
    view: 'anom', dop: null, dseg: null, dsens: null, dmetric: 'F1' };   // view: 'anom' (A-C) or 'det' (D-F)
  const DET = D.det;
  const ROWS = D.rows, ROWKEYS = ROWS.map(r => r.key), GROUP = Object.fromEntries(ROWS.map(r => [r.key, r.group]));
  const T0 = Object.fromEntries(D.rec.map(r => [r.op, r.t0]));

  // ------------------------------------------------------------------ helpers
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const q = h => `<span class="q" data-help="${h}">?</span>`;
  const unit = s => D.units[s] || '';
  const unitTxt = s => D.units[s] ? D.units[s] : 'unit not given in the dataset';
  const hms = sec => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':'); };
  const toSec = t => { const p = t.split(':').map(Number); return p[0] * 3600 + p[1] * 60 + p[2]; };
  const num = (x) => { const a = Math.abs(x); return a >= 10 ? a.toFixed(1) : a >= 1 ? a.toFixed(1) : a.toPrecision(2); };
  const name = k => `${A[k].op} · ${A[k].id}`;
  const cell = (k, s) => D.cells[k + '|' + s];
  const responds = c => c && c.kind !== 'none' && c.kind !== 'n/a';
  const leaking = k => A[k].cat === 'recurrent' || A[k].cat === 'permanent';
  const tri = (x, y, r, col) => `<path d="M${x - r},${y - r}L${x + r},${y - r}L${x},${y + r * 0.6}Z" fill="${col}"/>`;
  const txt = (x, y, t, o = {}) => `<text x="${x}" y="${y}" font-size="${o.fs || 10}" fill="${o.c || C.ink}" text-anchor="${o.a || 'start'}"${o.w ? ` font-weight="${o.w}"` : ''}${o.halo ? ' stroke="#fff" stroke-width="3" paint-order="stroke"' : ''}${o.attr || ''}>${esc(t)}</text>`;
  function ticks(lo, hi, n) {
    const span = hi - lo, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }

  // ------------------------------------------------------------------ texts
  const kindWord = { rise: 'rises', fall: 'falls', swing: 'swings above and below its level before', pattern: 'its regular pattern changes', spikes: 'shows short spikes' };
  function describe(c, s, k) {
    if (!c) return 'not analysed';
    if (!responds(c)) return 'no clear response';
    const ref = A[k].pb ? 'disturbance start' : 'start of the marked period';
    let t = kindWord[c.kind] || c.kind;
    if ((c.kind === 'rise' || c.kind === 'fall') && c.size != null) t += ` ${num(c.size)} ${unit(s) || '(no unit given)'}`;
    if (c.kind === 'swing' && c.size != null) t += ` (largest ${c.size > 0 ? '+' : '−'}${num(c.size)} ${unit(s)})`.replace(' )', ')');
    if (c.delay != null) t += ` · starts ${c.delay} s after ${ref}`;
    return t;
  }
  function recovered(c) {
    if (!responds(c) || c.kind === 'spikes') return '–';
    return c.rec === 'yes' ? `recovered${c.back ? ', at ' + c.back : ''}` : c.rec === 'partly'
      ? 'partly recovered (at least half-way back, not inside its band)' : 'not recovered within 10 min after the marked period';
  }
  const recMark = c => c.kind === 'spikes' ? '⋮' : c.rec === 'yes' ? '✓' : c.rec === 'partly' ? '½' : '✗';
  const arrow = c => ({ rise: '▲', fall: '▼', swing: '▲▼', pattern: '≈', spikes: '⋮' }[c.kind] || '');
  const arrowCol = c => c.kind === 'rise' ? C.up : c.kind === 'fall' ? C.dn : C.ink;

  const opsTable = `<table><tr class="m"><td>OP</td><td>pressure</td><td>recordings</td><td>anomalies</td></tr>${H.ops.map(o =>
    `<tr><td><b>${o.op}</b></td><td>${o.mbar} mbar</td><td>${o.normal} normal + 1 anomalous</td><td>${o.anomalies}</td></tr>`).join('')}</table>
    <div class="m">Pressure = median of PY23 in the normal run(s).</div>`;
  const cats = H.cats;
  const HELP = {
    ops: `<h4>Operating points</h4>${opsTable}`,
    recs: `<h4>Recordings</h4>Each operating point has one anomalous run (with an annotation file) and one normal run (OP31: two). Normal runs contain no annotated anomalies.`,
    sens: `<h4>The 11 project sensors</h4><table>${S11.map(s => `<tr><td><b>${s}</b></td><td>${esc(D.desc[s])}</td><td class="m">${esc(unit(s) || 'no unit given')}</td></tr>`).join('')}</table>`,
    anoms: `<h4>Annotated anomalies</h4><table><tr><td>transient</td><td>${cats.transient || 0}</td></tr><tr><td>recurrent</td><td>${cats.recurrent || 0}</td></tr><tr><td>permanent</td><td>${cats.permanent || 0}</td></tr><tr><td>no category</td><td>${cats.none || 0}</td></tr></table>
      <div class="m">${H.n_doc} of class ConfirmedAnomaly have a documented disturbance. ${H.n_undoc} of class Anomaly (all OP29) have none.</div>`,
    analysed: `<h4>Why ${H.n_analysed} of ${H.n_anoms}</h4>The test compares each sensor with its own level in the 5 min before onset and then checks recovery. Not possible for:
      <table><tr><td>OP17 A005, OP18 A004, OP22 A004</td><td>leaking sample valve over almost the whole run: no calm “before”</td></tr>
      <tr><td>OP29 A003</td><td>10 s at the very end of the recording: no “after”</td></tr>
      <tr><td>OP29 A004–A007</td><td>only in heater temperatures (T702, T704, T706, T708), not among the 11 sensors</td></tr></table>`,
    addl: `<h4>Annotated and additional responses</h4><b>Annotated response</b>: a sensor listed in the annotation file for this anomaly responds (all ${H.n_annresp} listed sensors among the 11 do).<br><b>Additional response</b>: another of the 11 sensors responds clearly although it is not listed.`,
    fa: `<h4>False-alarm check</h4>The same automatic test run on the 7 normal runs (windows of the same lengths, filled gap excluded) finds a “response” in ${(100 * D.fa.normal_resp / D.fa.normal_checks).toFixed(0)} % of checks (${D.fa.normal_resp.toLocaleString('en')} of ${D.fa.normal_checks.toLocaleString('en')}).<br>During the anomalies: ${(100 * D.fa.anom_resp / D.fa.anom_checks).toFixed(0)} % (${D.fa.anom_resp} of ${D.fa.anom_checks}, automatic, before the checks by eye).`,
    method: `<h4>Response</h4><b>Level before</b>: the sensor's level in the 5 min before onset (a straight-line drift if the batch drifts clearly).<br><b>Tolerance</b>: the larger of 4 × its robust noise and 3 × its measurement step.<br><b>Response</b>: the 15-s median stays outside the tolerance for ≥ 30 s and gets there quickly.<br><b>Back to normal</b>: within tolerance for ≥ 60 s, at the latest 10 min after the marked period.<br>Onset = disturbance start (no documented disturbance: start of the marked period).<br><br><b>False-alarm check</b>: the same automatic test on the 7 normal runs finds a “response” in ${(100 * D.fa.normal_resp / D.fa.normal_checks).toFixed(0)} % of checks (${D.fa.normal_resp.toLocaleString('en')} of ${D.fa.normal_checks.toLocaleString('en')}), against ${(100 * D.fa.anom_resp / D.fa.anom_checks).toFixed(0)} % during the anomalies (${D.fa.anom_resp} of ${D.fa.anom_checks}).<br>${H.n_rev} cells were checked by eye and corrected (✎ in the detail).`,
    rev: `<h4>✎ checked by eye</h4>${H.n_rev} cells where the automatic rule cannot follow the batch (late, fast-changing phases) or where a regular pattern changes. Each correction has a written reason, shown in the detail.`,
    unc: `<h4>○ uncertain</h4>A similar change also appears in the normal run at the same time since the start of the recording.`,
    nrange: `<h4>Normal run, 1–99 %</h4>The range covered by the normal run(s) of the same operating point, 1st to 99th percentile. OP18: filled gap excluded.`,
    tol: `<h4>Level before ± tolerance</h4>The band the sensor has to leave to count as a response (see the method (?) in B).`,
    gap: `<h4>Filled gap</h4>OP18 normal run, ${D.rec.find(r => r.op === 'OP18').normal[0].gaps.map(g => g[2] + '–' + g[3]).join(', ')}: all sensors follow a perfect straight line, most likely filled-in data. Excluded from the normal range.`,
    legB: `<h4>Reading B</h4><table>
      <tr><td>columns</td><td>temperatures from the bottom of the plant (T703, reboiler) to the top (T705), then pressures and flows; click a sensor name for its description</td></tr>
      <tr><td>each cell</td><td>deviation of the sensor from its level before onset, −5 to +15 min</td></tr>
      <tr><td><span style="color:#E07A3F">■</span> / <span style="color:#2F72B8">■</span></td><td>went up / went down, compared with the sensor's own level in the 5 min before the disturbance (the middle line)</td></tr>
      <tr><td>grey line</td><td>no response</td></tr>
      <tr><td>navy frame</td><td>annotated response (sensor listed in the annotation file)</td></tr>
      <tr><td>colour, no frame</td><td>additional response</td></tr>
      <tr><td>✎ / ○ (in C)</td><td>checked by eye / uncertain (also in the normal run)</td></tr>
      <tr><td>shading</td><td>yellow = documented disturbance (its width = how long it lasted); light red = the period the experts marked as anomalous; used only where no disturbance (cause) is documented (OP29 A002)</td></tr>
      <tr><td>bars on top</td><td>responses per sensor (of 15): recovered · partly recovered · not recovered · spikes only; ★ = annotated sensor. Click a sensor name to see what each colour means</td></tr></table>`,
    bands: `<h4>Shaded bands</h4><b style="color:#1F4E79">Blue-grey</b>: level before ± tolerance, the band the sensor has to leave to count as a response.<br><b style="color:#888780">Warm grey</b>: range of the normal run at the same operating point (1st–99th percentile; OP18 filled gap excluded).`,
    naB: `<h4>Not analysed: shape only</h4>The 8 anomalies the response test cannot handle are shown so that all 23 are visible. Each cell shows the sensor's own curve, scaled to the cell, in grey: no colour, because colour means that the test found a response.<br>Leaking valves: <b>whole run</b>; the others: −5 to +15 min around the start of the marked period. Dashed frame = annotated sensor.`,
    lA_anom: `<h4>Anomalous run</h4>Recording with disturbances. Length = recording time.`,
    lA_norm: `<h4>Normal run</h4>Recording without disturbances at the same operating point (OP31: two).`,
    lA_bar: `<h4>Anomaly</h4>Marked anomalous period from the annotation file. Label: ID · sensors responding of 11 (– = not analysed).`,
    lA_dist: `<h4>Disturbance applied</h4>Start of the documented disturbance.`,
    lA_leak: `<h4>Leaking sample valve</h4>Many short marked periods of spikes in the flow signals (OP17, OP18; OP22: one period over the whole run). The leak itself is documented for the whole recording, so it has no ▼ (that is why A shows 14 ▼ for 17 documented disturbances).<br>Each marked period is drawn at its time: <b>shorter than 10 min = a tick</b>, <b>longer = a line</b> along its full length (OP17: FT703's first period lasts 16 min; OP22: one period covers the whole run).`,
    lA_undoc: `<h4>No documented disturbance</h4>Entries of class Anomaly in the annotation file, without a documented disturbance (all OP29).`,
  };

  // ------------------------------------------------------------------ static skeleton
  const app = document.getElementById('app');
  const KPI_A = `<div class="kpi"><div class="v">${H.n_ops}</div><div class="l">operating points ${q('ops')}</div><div class="d">${H.p_lo}–${H.p_hi} mbar</div></div>
      <div class="kpi"><div class="v">${H.n_recs}</div><div class="l">recordings ${q('recs')}</div><div class="d">${H.n_norm} normal · ${H.n_anom} anomalous</div></div>
      <div class="kpi"><div class="v">${H.hours} h</div><div class="l">of data</div><div class="d">1 row per second</div></div>
      <div class="kpi"><div class="v">${S11.length}</div><div class="l">sensors ${q('sens')}</div><div class="d">5 temperatures · 3 pressure signals · 3 flows</div></div>
      <div class="kpi"><div class="v">${H.n_anoms}</div><div class="l">annotated anomalies ${q('anoms')}</div><div class="d">${H.n_doc} with a documented disturbance · ${H.n_undoc} without</div></div>`;
  app.innerHTML = `
  <div id="hdr">
    <div id="brand"><div class="bar"></div><div><div class="brow"><h1>StillWatch</h1><span id="vsw"></span></div><div class="sub">Laboratory batch distillation of butan-1-ol, propan-2-ol and water</div></div></div>
    <div id="kpis"></div>
  </div>
  <div id="viewA">
  <div class="panel" id="pA">
    <div class="ptitle"><span class="letter">A</span><span class="pname">Recordings and annotated anomalies</span>
      <span class="seg"><button data-aview="time">by recording time</button><button data-aview="aligned">aligned at disturbance</button></span>
      <span class="hint">click an anomaly for its details · click an operating point to filter</span><span id="Abtn"></span></div>
    <div id="Abody"></div>
  </div>
  <div id="row">
  <div class="panel" id="pB">
    <div class="ptitle"><span class="letter">B</span><span class="pname">Response fingerprints</span><span id="Bbtn" style="margin-left:auto"></span></div>
    <div class="pmeta" id="Bmeta">${H.n_analysed} of ${H.n_anoms} anomalies analysed ${q('analysed')} · ${H.n_resp} sensor responses (${H.n_annresp} annotated) ${q('addl')} · ${H.n_back} recovered ${q('method')}</div>
    <div id="Bbody"></div>
    <div class="foot" id="Bfoot"></div>
  </div>
  <div class="panel" id="pC"><div class="ptitle" id="Ctitle"></div><div id="Cbody"></div></div>
  </div>
  </div>
  <div id="viewD" style="display:none">
  <div class="panel" id="pD"><div class="ptitle" id="Dtitle"></div><div id="Dbody"></div></div>
  <div id="rowD">
  <div class="panel" id="pE"><div class="ptitle" id="Etitle"></div><div id="Ebody"></div></div>
  <div class="panel" id="pF"><div class="ptitle" id="Ftitle"></div><div id="Fbody"></div></div>
  </div>
  </div>
  <div class="foot" id="src">Data: Arweiler, Jungjohann, Muraleedharan et al., Batch Distillation Data for Developing Machine Learning Anomaly Detection Methods, Sci Data 13, 513 (2026) · doi.org/10.5281/zenodo.17395544</div>`;
  document.body.insertAdjacentHTML('beforeend', `<div id="tip"></div><div id="pin"></div>`);
  const A_LEGEND = [
    [`<i style="width:16px;border-top:1.5px solid ${C.mut}"></i>anomalous run`, 'lA_anom'],
    [`<i style="width:16px;border-top:1.5px dashed ${C.grey}"></i>normal run`, 'lA_norm'],
    [`<i style="width:14px;height:7px;background:${C.red}"></i>anomaly`, 'lA_bar'],
    [`<i style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid ${C.red}"></i>disturbance`, 'lA_dist'],
    [`<i style="width:2px;height:9px;background:${C.leak}"></i>leaking valve`, 'lA_leak'],
    [`<i style="width:14px;height:7px;background:${C.red};opacity:.4"></i>no documented disturbance`, 'lA_undoc']]
    .map(([h, k]) => `<span>${h} ${q(k)}</span>`).join('');

  // ------------------------------------------------------------------ layout
  let LAY = {};
  function layout() {
    // design canvas about 1500 x 930: on bigger screens everything is scaled up, not stretched
    const F = Math.max(0.75, Math.min(2.6, Math.min(window.innerWidth / 1360, window.innerHeight / 845)));
    const Wl = window.innerWidth / F, Hl = window.innerHeight / F, W = Wl - 8;
    app.style.width = Wl + 'px'; app.style.height = Hl + 'px'; app.style.transform = `scale(${F})`;
    tip.style.transform = `scale(${F})`; document.getElementById('pin').style.transform = `scale(${F})`;
    const avail = Hl - 58 - 16 - 3 * 6 - 6;
    document.getElementById('viewA').style.display = st.view === 'det' ? 'none' : 'flex';
    document.getElementById('viewD').style.display = st.view === 'det' ? 'flex' : 'none';
    if (st.view === 'det') { LAY = { F, W, avail }; return; }
    const aH = Math.max(210, Math.round(avail * 0.36)), rowH = avail - aH;
    // focus 'B': overview (B 60 %), 'C': detail large (B narrow 30 %, A stays), 'full': C fills the page
    const full = st.focus === 'full', fullA = st.focus === 'fullA', fullB = st.focus === 'fullB';
    const inner = W - 6, bW = full ? 0 : fullB ? W : Math.round(inner * (st.focus === 'B' ? 0.6 : 0.3)), cW = full ? W : fullB ? 0 : inner - bW;
    const rH = full || fullB ? avail + 6 : rowH;
    const aHt = fullA ? avail + 6 : aH;
    LAY = { F, W, aH: aHt, rowH: rH, bW, cW };
    document.getElementById('row').style.display = fullA ? 'none' : 'flex';
    document.getElementById('pA').style.display = full || fullB ? 'none' : 'block';
    document.getElementById('pC').style.display = fullB ? 'none' : 'block';
    document.getElementById('pB').style.display = full ? 'none' : 'block';
    document.getElementById('pA').style.height = aHt + 'px';
    document.getElementById('row').style.height = rH + 'px';
    document.getElementById('pB').style.width = bW + 'px';
    document.getElementById('pC').style.width = cW + 'px';
  }

  // ------------------------------------------------------------------ A
  function renderA() {
    document.getElementById('Abtn').innerHTML = st.focus === 'fullA' ? '<button class="btn back" data-focus="B">← Back <span style="opacity:.7">(Esc)</span></button>' : '<button class="btn" data-focus="fullA">⇱ enlarge</button>';
    document.querySelectorAll('[data-aview]').forEach(b => b.classList.toggle('on', b.dataset.aview === st.aView));
    const w = LAY.W - 2, h = LAY.aH - 28 - 17, L = 82, R = 118, top = 12, bot = 24;
    const rowH = (h - top - bot) / OPS.length;
    let s = `<svg width="${w}" height="${h}">
      <defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#888780" stroke-width="1"/></pattern></defs>`;
    const aligned = st.aView === 'aligned';
    if (aligned) { document.getElementById('Abody').innerHTML = `<div class="legend" style="height:17px;padding-left:${L}px">${A_LEGEND_AL}</div>` + alignedSVG(w, h); return; }
    const xmax = Math.max(...D.rec.map(r => Math.max(r.anom_len, ...r.normal.map(n => n.len))));
    const X = aligned ? (m => L + (m + 5) / (AMAX + 5) * (w - L - R)) : (m => L + m / xmax * (w - L - R));
    // axis
    const tk = aligned ? [-5, 0, 5, 10, 15, 20, 25, 30, 35] : ticks(0, xmax, 8);
    tk.forEach(v => { s += `<line x1="${X(v)}" x2="${X(v)}" y1="${h - bot}" y2="${h - bot + 4}" stroke="${C.grey}"/>` + txt(X(v), h - bot + 14, aligned && v > 0 ? '+' + v : v, { fs: 9.5, c: C.mut, a: 'middle' }); });
    s += `<line x1="${L}" x2="${w - R}" y1="${h - bot}" y2="${h - bot}" stroke="${C.grey}"/>`;
    s += txt(w - R, h - 1, aligned ? 'minutes after the disturbance started · yellow = disturbance · red = marked anomalous · +x min = marked period continues after the disturbance ended' : 'minutes since start of recording', { fs: 9.5, c: C.mut, a: 'end' });
    if (aligned) s += `<line x1="${X(0)}" x2="${X(0)}" y1="${top - 6}" y2="${h - bot}" stroke="${C.ink}" stroke-width=".8"/>`;
    s += txt(w - 30, top - 3, 'anomalies', { fs: 9, c: C.mut, a: 'middle' });
    D.rec.forEach((r, i) => {
      const yc = top + rowH * (i + 0.62), dim = st.op && st.op !== r.op ? ' class="dim"' : '';
      s += `<g${dim}>`;
      s += `<g class="hit" data-op="${r.op}">${txt(L - 10, yc - 1, r.op, { fs: 13, w: 700, a: 'end' })}${txt(L - 10, yc + 11, r.mbar + ' mbar', { fs: 10, c: C.mut, a: 'end' })}</g>`;
      s += txt(w - 30, yc + 4, A_count(r.op), { fs: 12.5, a: 'middle' });
      const keys = r.keys;
      if (!aligned) {
        s += `<rect x="${L}" y="${yc - rowH * 0.5}" width="${X(r.anom_len) - L}" height="${rowH * 0.9}" fill="transparent" data-row="${r.op}"/>`;
        r.normal.forEach((n, j) => {
          const yn = yc - rowH * 0.42 + j * 3.5;
          s += `<line x1="${X(0)}" x2="${X(n.len)}" y1="${yn}" y2="${yn}" stroke="#8F9AA6" stroke-width="1.5" stroke-dasharray="5 3"/>`;
          s += `<rect x="${X(0)}" y="${yn - 4}" width="${X(n.len) - X(0)}" height="8" fill="transparent" data-nrow="${r.op}|${j}"/>`;
          n.gaps.forEach(g => { s += `<rect x="${X(g[0])}" y="${yn - 4}" width="${X(g[1]) - X(g[0])}" height="8" fill="url(#hatch)" stroke="#888780" stroke-width=".5"/>` +
            txt(X(g[0]) - 4, yn + 3.5, 'filled gap ⓘ', { fs: 9.5, c: C.mut, a: 'end', halo: 1, attr: ' data-help="gap" style="cursor:help"' }); });
        });
        s += `<line x1="${X(0)}" x2="${X(r.anom_len)}" y1="${yc}" y2="${yc}" stroke="${C.mut}" stroke-width="1.8"/>`;
        const rightLabels = [], seen = new Set();
        // undocumented entries first, so that documented anomalies lie on top and stay clickable
        keys.slice().sort((x, y) => (A[y].cat === 'none') - (A[x].cat === 'none')).forEach(k => {
          const a = A[k], sel = k === st.key;
          const lo = Math.min(...a.iv.map(v => v[0])), hi = Math.max(...a.iv.map(v => v[1]));
          if (leaking(k)) {
            a.iv.forEach(v => { s += v[1] - v[0] > 10 ? `<line x1="${X(v[0])}" x2="${X(v[1])}" y1="${yc + 7}" y2="${yc + 7}" stroke="${C.leak}" stroke-width="2.5" opacity=".6"/>`
              : `<line x1="${X(v[0])}" x2="${X(v[0])}" y1="${yc + 3}" y2="${yc + 12}" stroke="${C.leak}" stroke-width="1.5" opacity=".6"/>`; });
            rightLabels.push(k);
            s += `<rect class="hit" data-k="${k}" x="${X(lo)}" y="${yc + 1}" width="${Math.max(6, X(hi) - X(lo))}" height="11" fill="transparent"/>`;
            if (sel) s += `<rect x="${X(lo) - 2}" y="${yc + 1}" width="${X(hi) - X(lo) + 4}" height="11" fill="none" stroke="${C.ink}" stroke-width="1.4"/>`;
            return;
          }
          const und = a.cat === 'none';
          if (und && !a.analysed) {   // OP29 A004-A007: same period, under OP29 A001 -> thin bar below the line
            const sig = a.iv.map(v => v.join()).join(); rightLabels.push(k);
            if (seen.has(sig)) return; seen.add(sig);
            a.iv.forEach(v => { s += `<rect x="${X(v[0])}" y="${yc + 5}" width="${Math.max(1.5, X(v[1]) - X(v[0]))}" height="5" fill="${C.red}" opacity=".45"/>`; });
            if (sel) s += `<rect x="${X(lo) - 2}" y="${yc + 1.5}" width="${X(hi) - X(lo) + 4}" height="7" fill="none" stroke="${C.ink}" stroke-width="1.4"/>`;
            s += `<rect class="hit" data-k="${k}" x="${X(lo)}" y="${yc + 2}" width="${Math.max(6, X(hi) - X(lo))}" height="8" fill="transparent"/>`;
            return;
          }
          a.iv.forEach(v => { s += `<rect x="${X(v[0])}" y="${yc - 5}" width="${Math.max(2, X(v[1]) - X(v[0]))}" height="10" fill="${C.red}" opacity="${und ? .4 : 1}"/>`; });
          if (a.pb_min != null) s += tri(X(a.pb_min), yc - 11, 5, C.red);
          if (a.analysed) s += txt(X(lo) + 4, yc - 8, a.id, { fs: 11.5, c: sel ? C.ink : C.mut, w: sel ? 700 : null, halo: 1 });
          else if (und) rightLabels.push(k);
          if (sel) s += `<rect x="${X(lo) - 3}" y="${yc - 7}" width="${X(hi) - X(lo) + 6}" height="14" fill="none" stroke="${C.ink}" stroke-width="1.8"/>`;
          s += `<rect class="hit" data-k="${k}" x="${X(lo) - 3}" y="${yc - 13}" width="${Math.max(8, X(hi) - X(lo) + 6)}" height="18" fill="transparent"/>`;
        });
        if (rightLabels.length) {
          const ks = [...new Set(rightLabels)].sort((x, y) => A[x].id.localeCompare(A[y].id)), ids = ks.map(x => A[x].id);
          const lab = ids.length > 2 ? `${ids[0]}–${ids[ids.length - 1]} · –` : ids.map(x => x + ' · –').join('  ');
          s += txt(X(r.anom_len) + 6, yc + 4, lab, { fs: 10.5, c: C.mut, attr: ` class="hit" data-kl="${ks.join(',')}" style="text-decoration:underline dotted"` });
        }
      } else {
        const lanes = keys.filter(k => A[k].pb), leak = keys.filter(leaking), und = keys.filter(k => A[k].cat === 'none');
        const lh = Math.min(7.5, (rowH - 4) / Math.max(1, lanes.length));
        lanes.forEach((k, j) => {
          const a = A[k], y = yc - lanes.length * lh / 2 + j * lh, sel = k === st.key;
          s += `<rect x="${X(a.ref_dist[0])}" y="${y}" width="${Math.max(1, X(a.ref_dist[1]) - X(a.ref_dist[0]))}" height="${lh - 1.5}" fill="${C.dist}" opacity=".55"/>`;
          let last = -1e9;
          a.ref_iv.forEach(v => {
            s += `<rect x="${X(Math.max(-5, v[0]))}" y="${y + (lh - 1.5) * 0.2}" width="${Math.max(1.5, X(Math.min(AMAX, v[1])) - X(Math.max(-5, v[0])))}" height="${(lh - 1.5) * 0.6}" fill="${C.red}"/>`;
            last = Math.max(last, v[1]);
          });
          if (a.tail != null) s += txt(X(last) + 3, y + lh - 1.5, `+${a.tail.toFixed(1)} min`, { fs: 8.5, c: C.mut });
          s += txt(X(-5) + 2, y + lh - 1.5, a.id, { fs: 8.5, c: sel ? C.ink : C.mut, w: sel ? 700 : null });
          if (sel) s += `<rect x="${X(-5)}" y="${y - 0.5}" width="${X(24.5) - X(-5)}" height="${lh}" fill="none" stroke="${C.ink}" stroke-width="1.2"/>`;
          s += `<rect class="hit" data-k="${k}" x="${X(-5)}" y="${y - 0.5}" width="${X(24.5) - X(-5)}" height="${lh}" fill="transparent"/>`;
        });
        const notes = [];
        if (leak.length) notes.push([leak[0], leak.map(k => A[k].id).join(', ') + ': leaking valve over the whole run', C.leak]);
        if (und.length) notes.push([und[0], `${A[und[0]].id}–${A[und[und.length - 1]].id}: no documented disturbance`, C.mut]);
        notes.forEach(([k, t, col], j) => { s += txt(X(25), yc + 3 + (j - (notes.length - 1) / 2) * 11, t, { fs: 9.5, c: col, attr: ` data-k="${k}" class="hit"` }); });
      }
      s += '</g>';
    });
    document.getElementById('Abody').innerHTML = `<div class="legend" style="height:17px;padding-left:${L}px">${A_LEGEND}</div>` + s + '</svg>';
  }
  const AMAX = 35;
  const A_LEGEND_AL = [
    [`<i style="width:14px;height:9px;background:${C.dist};opacity:.6"></i>disturbance`, ''],
    [`<i style="width:14px;height:5px;background:${C.red}"></i>marked anomalous`, 'lA_bar'],
    [`<span style="color:${C.mut}">+x min</span> = marked period continues after the disturbance ended`, '']]
    .map(([h, k]) => `<span>${h}${k ? ' ' + q(k) : ''}</span>`).join('');
  // aligned view: one row per anomaly with a documented disturbance, grouped by operating point
  function alignedSVG(w, h) {
    const L = 150, R = 250, top = 6, bot = 24, lanes = [], AL = 25;
    // every operating point gets at least two lane heights, so the name and the pressure fit underneath each other
    const units = D.rec.reduce((n, r) => n + Math.max(2, r.keys.filter(k => A[k].pb).length), 0);
    const ru = (h - top - bot) / units, X = m => L + (m + 5) / (AL + 5) * (w - L - R);
    let s = `<svg width="${w}" height="${h}">`;
    [-5, 0, 5, 10, 15, 20, 25].forEach(v => { s += `<line x1="${X(v)}" x2="${X(v)}" y1="${top}" y2="${h - bot}" stroke="${v === 0 ? C.ink : '#EEF1F4'}" stroke-width="${v === 0 ? .9 : 1}"/>` + txt(X(v), h - bot + 14, v > 0 ? '+' + v : v, { fs: 9.5, c: C.mut, a: 'middle' }); });
    s += txt(X(AL), h - 1, 'minutes after the disturbance started', { fs: 9.5, c: C.mut, a: 'end' });
    let yy = top;
    D.rec.forEach(r => {
      const ks = r.keys.filter(k => A[k].pb), dim = st.op && st.op !== r.op ? ' class="dim"' : '';
      const span = ru * Math.max(2, ks.length), rh = span / ks.length;
      const y0 = yy, y1 = yy + span, ym = (y0 + y1) / 2;
      s += `<g${dim}>`;
 if (y0 > top) s += `<line x1="8" x2="${w - 8}" y1="${y0}" y2="${y0}" stroke="${C.line}"/>`;
      s += `<g class="hit" data-op="${r.op}">${txt(76, ym - 1, r.op, { fs: 13, w: 700, a: 'end' })}${txt(76, ym + 10, r.mbar + ' mbar', { fs: 9.5, c: C.mut, a: 'end' })}</g>`;
      s += txt(w - 30, ym + 4, A_count(r.op), { fs: 12.5, a: 'middle' });
      const notes = [], leak = r.keys.filter(leaking), und = r.keys.filter(k => A[k].cat === 'none');
      if (leak.length) notes.push([leak[0], leak.map(k => A[k].id).join(', ') + ': leaking valve (whole run)', C.leak]);
      if (und.length) notes.push([und[0], `${A[und[0]].id}–${A[und[und.length - 1]].id}: no documented disturbance`, C.mut]);
      notes.forEach(([k, t, col], j) => { s += txt(X(AL) + 12, ym + 4 + (j - (notes.length - 1) / 2) * 12, t, { fs: 10, c: col, attr: ` data-k="${k}" class="hit"` }); });
      ks.forEach((k, j) => {
        const a = A[k], y = y0 + rh * j, sel = k === st.key, hh = Math.min(24, rh - 2), yb = y + (rh - hh) / 2;
        if (sel) s += `<rect x="${L - 44}" y="${y + 0.5}" width="${X(AL) - L + 44}" height="${rh - 1}" fill="${C.sel}"/>`;
        s += txt(L - 8, y + rh / 2 + 4, a.id, { fs: 11, a: 'end', w: sel ? 700 : null, c: sel ? C.ink : C.mut });
        s += `<rect x="${X(a.ref_dist[0])}" y="${yb}" width="${Math.max(1, X(a.ref_dist[1]) - X(a.ref_dist[0]))}" height="${hh}" fill="${C.dist}" opacity=".6"/>`;
        let last = -1e9;
        a.ref_iv.forEach(v => { s += `<rect x="${X(Math.max(-5, v[0]))}" y="${yb + hh * 0.3}" width="${Math.max(1.5, X(Math.min(AL, v[1])) - X(Math.max(-5, v[0])))}" height="${hh * 0.45}" fill="${C.red}"/>`; last = Math.max(last, v[1]); });
        if (a.tail != null) s += txt(X(last) + 5, y + rh / 2 + 4, `+${a.tail.toFixed(1)} min`, { fs: 11, c: C.ink });
        s += `<rect class="hit" data-k="${k}" x="${L - 44}" y="${y}" width="${X(AL) - L + 44}" height="${rh}" fill="transparent"/>`;
      });
      yy = y1;
      s += '</g>';
    });
    return s + '</svg>';
  }
  const A_count = op => Object.values(A).filter(a => a.op === op).length;

  // ------------------------------------------------------------------ B
  function renderB(el, w, h, compact) {
    const big = !compact, gw = compact ? 12 : 150, rlw = compact ? 62 : 76, rw = compact ? 36 : 64, top = compact ? 58 : 84, bot = 16;
    const NA = st.showNA ? D.rows_na : [], gapU = 1, naU = 0.75;   // the 8 not-analysed rows: collapsed by default
    const rh = (h - top - bot) / (ROWS.length + gapU + (st.showNA ? naU * NA.length : 0)), rhn = rh * naU, cw = (w - gw - rlw - rw) / S11.length, x0 = gw + rlw;
    let s = `<svg width="${w}" height="${h}"><defs><pattern id="hatchB" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#D5DBE1" stroke-width="1.2"/></pattern></defs>`;
    s += txt(w - rw + 4, top - 6, compact ? 'resp.' : 'resp. · recovered', { fs: 10, c: C.mut });
    const hb = top - 30;
    S11.forEach((sn, j) => {
      const b = D.bars[sn], cx = x0 + cw * j, bx = cx + cw * 0.24, bwid = cw * 0.38;
      s += `<rect x="${bx}" y="${top - 22 - hb}" width="${bwid}" height="${hb}" fill="${C.bg}"/>`;
      let y = top - 22;
      [['yes', C.yes], ['partly', C.partly], ['no', C.no], ['spikes', C.spikes]].forEach(([k, col]) => {
        const hh = hb * b[k] / 15; if (hh > 0) { y -= hh; s += `<rect x="${bx}" y="${y}" width="${bwid}" height="${hh}" fill="${col}"/>`; } });
      if (!compact) s += txt(bx + bwid + 3, top - 35 + (b.star ? -1 : 10), `${b.n}/15`, { fs: 10, c: C.mut }) + (b.star ? txt(bx + bwid + 3, top - 24, `★${b.star}`, { fs: 10, c: C.mut }) : '');
      s += `<rect class="hit" data-bar="${sn}" x="${cx}" y="${top - 22 - hb}" width="${cw}" height="${hb + 22}" fill="transparent"/>`;
      s += txt(cx + cw / 2, top - 7, sn, { fs: compact ? Math.min(9.5, cw / 4.2) : 12, w: 700, a: 'middle', attr: ` class="hit" data-bar="${sn}" style="text-decoration:underline dotted"` });
    });
    // groups
    let gi = 0;
    while (gi < ROWS.length) {
      let gj = gi; while (gj < ROWS.length && ROWS[gj].group === ROWS[gi].group) gj++;
      const y0 = top + rh * gi + 2, y1 = top + rh * gj - 2, g = ROWS[gi].group;
      s += `<rect x="6" y="${y0}" width="3" height="${y1 - y0}" fill="#888780"><title>${esc(g)}</title></rect>`;
      if (compact) { gi = gj; continue; }
      const words = g.split(' '), room = gw - 16, two = g.length * 11 * 0.56 > room && (y1 - y0) > 24;
      if (two) { const m = Math.ceil(words.length / 2); s += txt(14, (y0 + y1) / 2 - 2, words.slice(0, m).join(' '), { fs: 11 }) + txt(14, (y0 + y1) / 2 + 11, words.slice(m).join(' '), { fs: 11 }); }
      else s += txt(14, (y0 + y1) / 2 + 4, g, { fs: Math.min(11, room / (g.length * 0.56)) });
      gi = gj;
    }
    const N = 121, px = i => i / (N - 1);
    ROWS.forEach((r, i) => {
      const y = top + rh * i, sel = r.key === st.key, dim = st.op && st.op !== A[r.key].op ? ' class="dim"' : '';
      s += `<g${dim}>`;
      if (sel) s += `<rect x="${gw - 6}" y="${y}" width="${w - gw}" height="${rh}" fill="${C.sel}"/>`;
      s += txt(x0 - 6, y + rh / 2 + 4, r.label, { fs: compact ? 10 : 11.5, a: 'end', w: sel ? 700 : null, attr: ` class="hit" data-k="${r.key}"` });
      s += txt(w - rw + 4, y + rh / 2 + 4, `${r.n}/11`, { fs: compact ? 10 : 11 }) + (compact ? '' : txt(w - rw + 42, y + rh / 2 + 4, r.nb, { fs: 11, c: C.back }));
      S11.forEach((sn, j) => {
        const c = cell(r.key, sn), cx = x0 + cw * j + 2, cy = y + 1.5, ww = cw - 4, hh = rh - 3, on = responds(c);
        const Y = v => cy + hh / 2 - v / 8.5 * hh / 2, Xc = f => cx + f * ww;
        const sh = Math.min(900, r.shade);
        s += `<rect x="${Xc(px(30))}" y="${cy}" width="${Xc((sh + 300) / 1200) - Xc(px(30))}" height="${hh}" fill="${r.nodist ? C.red : C.dist}" opacity="${r.nodist ? (on ? .10 : .05) : (on ? .16 : .06)}"/>`;
        s += `<line x1="${cx}" x2="${cx + ww}" y1="${Y(0)}" y2="${Y(0)}" stroke="${C.grey}" stroke-width=".5"/>`;
        let line = '', up = '', dn = '', started = false;
        c.d.forEach((v, k) => {
          if (v == null) { started = false; return; }
          const xx = Xc(px(k)).toFixed(1); line += (started ? 'L' : 'M') + xx + ',' + Y(v).toFixed(1); started = true;
        });
        if (on) {
          const pts = c.d.map((v, k) => [Xc(px(k)).toFixed(1), v == null ? 0 : v]);
          up = `M${cx},${Y(0)}` + pts.map(p => `L${p[0]},${Y(Math.max(0, p[1])).toFixed(1)}`).join('') + `L${cx + ww},${Y(0)}Z`;
          dn = `M${cx},${Y(0)}` + pts.map(p => `L${p[0]},${Y(Math.min(0, p[1])).toFixed(1)}`).join('') + `L${cx + ww},${Y(0)}Z`;
          s += `<path d="${up}" fill="${C.up}" opacity=".55"/><path d="${dn}" fill="${C.dn}" opacity=".55"/><path d="${line}" fill="none" stroke="${C.ink}" stroke-width="${big ? .8 : .6}"/>`;
        } else s += `<path d="${line}" fill="none" stroke="${C.line}" stroke-width="${big ? .8 : .6}"/>`;
        if (c.ann) s += `<rect x="${cx - 1}" y="${cy - 0.5}" width="${ww + 2}" height="${hh + 1}" fill="none" stroke="${C.pu}" stroke-width="1.3"/>`;
        if (sel && sn === st.s) s += `<rect x="${cx - 2}" y="${cy - 1.5}" width="${ww + 4}" height="${hh + 3}" fill="none" stroke="${C.ink}" stroke-width="2.4"/>`;
        s += `<rect class="hit" data-k="${r.key}" data-s="${sn}" x="${cx - 2}" y="${y}" width="${ww + 4}" height="${rh}" fill="transparent"/>`;
      });
      s += '</g>';
    });
    // ---- the 8 not-analysed anomalies: grey shape only, hatched, no colour (colour = our test found a response)
    const yNA = top + rh * (ROWS.length + gapU);
    const tg = st.showNA ? `▾ hide the ${D.rows_na.length} not analysed` : `▸ show the ${D.rows_na.length} not analysed (shape only)`;
    const yT = top + rh * ROWS.length;   // the toggle row
    s += `<g class="hit" data-togglena="1"><rect x="0" y="${yT}" width="${w}" height="${rh}" fill="transparent"/>` +
      txt(compact ? 4 : 14, yT + rh / 2 + 4, tg, { fs: compact ? 9.5 : 11, c: C.pu, w: 700 }) + '</g>';
    if (st.showNA) {
    s += `<rect x="6" y="${yNA + 2}" width="3" height="${rhn * NA.length - 4}" fill="#B4B2A9"/>`;
    if (!compact) s += txt(14, yNA + rhn * NA.length / 2 - 2, 'Not analysed', { fs: 11, c: C.mut }) + txt(14, yNA + rhn * NA.length / 2 + 11, 'shape only ⓘ', { fs: 10, c: C.mut, attr: ' data-help="naB" style="cursor:help"' });
    s += `<line x1="6" x2="${w - 4}" y1="${yNA - 1}" y2="${yNA - 1}" stroke="${C.line}" stroke-dasharray="3 3"/>`;
    NA.forEach((r, i) => {
      const y = yNA + rhn * i, sel = r.key === st.key, dim = st.op && st.op !== A[r.key].op ? ' class="dim"' : '';
      s += `<g${dim}>`;
      if (sel) s += `<rect x="${gw - 6}" y="${y}" width="${w - gw}" height="${rhn}" fill="${C.sel}"/>`;
      s += txt(x0 - 6, y + rhn / 2 + 4, r.label, { fs: compact ? 9.5 : 10.5, c: C.mut, a: 'end', w: sel ? 700 : null, attr: ` class="hit" data-k="${r.key}"` });
      s += txt(w - rw + 4, y + rhn / 2 + 4, r.whole ? (compact ? 'run' : 'whole run') : '–', { fs: compact ? 9 : 10, c: C.mut });
      S11.forEach((sn, j) => {
        const c = cell(r.key, sn), cx = x0 + cw * j + 2, cy = y + 1.5, ww = cw - 4, hh = rhn - 3;
        const Y = v => cy + hh / 2 - v / 8.5 * hh / 2, Xc = f => cx + f * ww;
        s += `<rect x="${cx}" y="${cy}" width="${ww}" height="${hh}" fill="url(#hatchB)"/>`;
        if (r.shade != null) s += `<rect x="${Xc(px(30))}" y="${cy}" width="${Xc((Math.min(900, Math.max(10, r.shade)) + 300) / 1200) - Xc(px(30))}" height="${hh}" fill="${C.red}" opacity=".08"/>`;
        let line = '', started = false;
        c.d.forEach((v, k) => { if (v == null) { started = false; return; } line += (started ? 'L' : 'M') + Xc(px(k)).toFixed(1) + ',' + Y(v).toFixed(1); started = true; });
        s += `<path d="${line}" fill="none" stroke="#8F9AA6" stroke-width="${big ? .8 : .6}"/>`;
        if (c.ann) s += `<rect x="${cx - 1}" y="${cy - 0.5}" width="${ww + 2}" height="${hh + 1}" fill="none" stroke="${C.pu}" stroke-width="1.2" stroke-dasharray="3 2"/>`;
        if (sel && sn === st.s) s += `<rect x="${cx - 2}" y="${cy - 1.5}" width="${ww + 4}" height="${hh + 3}" fill="none" stroke="${C.ink}" stroke-width="2.4"/>`;
        s += `<rect class="hit" data-k="${r.key}" data-s="${sn}" x="${cx - 2}" y="${y}" width="${ww + 4}" height="${rhn}" fill="transparent"/>`;
      });
      s += '</g>';
    });
    }
    { const cx = x0 + 2, ww = cw - 4, yb = h - 4;   // time scale under the first column
      (compact ? [[-300, '−5'], [900, '+15']] : [[-300, '−5'], [0, '0'], [900, '+15 min']]).forEach(([t, l]) => { s += txt(cx + (t + 300) / 1200 * ww, yb, l, { fs: 9, c: C.mut, a: t === 900 ? 'end' : 'middle' }); }); }
    el.innerHTML = s + '</svg>';
  }
  function footB(compact) {
    if (compact) return `grey rows: not analysed ${q('analysed')}`;
    return `<span style="color:${C.up}">■</span> went up · <span style="color:${C.dn}">■</span> went down · <span style="color:${C.pu}">▢</span> annotated response · <span style="background:${C.dist};opacity:.7;display:inline-block;width:10px;height:9px;vertical-align:-1px"></span> disturbance · <span style="background:${C.red};opacity:.35;display:inline-block;width:10px;height:9px;vertical-align:-1px"></span> anomaly marked by experts, cause unknown · legend ${q('legB')}` +
      ` &nbsp;|&nbsp; grey hatched rows: shown, not analysed (${D.not_analysed.length} of ${H.n_anoms}) ${q('analysed')}`;
  }


  // ------------------------------------------------------------------ C
  function cTitle(el) {
    const a = A[st.key], forced = leaking(st.key);
    const full = st.focus === 'full';
    const nav = full ? `<button class="btn back" data-focus="C">← Back <span style="opacity:.7">(Esc)</span></button>` : '';
    const step = full ? `<button class="btn" data-step="-1" title="previous anomaly (↑)">‹ previous</button><button class="btn" data-step="1" title="next anomaly (↓)">next ›</button>`
      : '<button class="btn" data-focus="full" title="show only the detail, as large as possible">⛶ full page</button>';
    el.innerHTML = `${nav}<span class="letter">C</span><span class="pname">Detail · ${a.op} · ${a.id} · ${st.s}${a.annotated.includes(st.s) ? ' ★' : ''}</span>
 ${st.focus === 'B' ? '<button class="btn" data-focus="C">⇱ enlarge</button>' : step}
      <span class="seg" style="margin-left:auto"><button data-cview="win" class="${!forced && st.cView === 'win' ? 'on' : ''}"${forced ? ' disabled title="leaking valve: the leak lasts the whole recording, so only the whole run is shown" style="color:#B4B2A9;cursor:not-allowed"' : ''}>${st.focus === 'B' ? 'anomaly' : 'around the anomaly'}</button><button data-cview="whole" class="${forced || st.cView === 'whole' ? 'on' : ''}">${st.focus === 'B' ? 'whole run' : 'whole run vs normal run'}</button></span>`;
  }
  function sensorOrder(k) {
    const a = A[k];
    if (a.analysed) {
      const on = S11.filter(s => responds(cell(k, s))).sort((x, y) => (cell(k, x).delay ?? 1e9) - (cell(k, y).delay ?? 1e9));
      return on.concat(S11.filter(s => !on.includes(s)));
    }
    return a.annotated.concat(S11.filter(s => !a.annotated.includes(s)));
  }
  function spark(c, shade, nodist, w, h) {
    const N = c.d.length, X = i => i / (N - 1) * w, Y = v => h / 2 - v / 8.5 * (h / 2 - 1), on = responds(c);
    let o = `<svg width="${w}" height="${h}" style="display:block">`;
    o += `<rect x="${X(30)}" y="0" width="${X(30 + Math.min(900, shade) / 10) - X(30)}" height="${h}" fill="${nodist ? C.red : C.dist}" opacity="${on ? .14 : .06}"/>`;
    o += `<line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" stroke="${C.grey}" stroke-width=".5"/>`;
    let line = '', st2 = false; c.d.forEach((v, i) => { if (v == null) { st2 = false; return; } line += (st2 ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); st2 = true; });
    if (on) {
      const pts = c.d.map((v, i) => [X(i).toFixed(1), v == null ? 0 : v]);
      o += `<path d="M0,${Y(0)}${pts.map(p => `L${p[0]},${Y(Math.max(0, p[1])).toFixed(1)}`).join('')}L${w},${Y(0)}Z" fill="${C.up}" opacity=".55"/>`;
      o += `<path d="M0,${Y(0)}${pts.map(p => `L${p[0]},${Y(Math.min(0, p[1])).toFixed(1)}`).join('')}L${w},${Y(0)}Z" fill="${C.dn}" opacity=".55"/>`;
    }
    return o + `<path d="${line}" fill="none" stroke="${on ? C.ink : C.line}" stroke-width=".8"/></svg>`;
  }
  function sensorListHTML(rowH) {
    const k = st.key, a = A[k], row = ROWS.find(r => r.key === k);
    const order = a.analysed ? sensorOrder(k) : a.annotated;
    const rows = order.map(s => {
      const c = a.analysed ? cell(k, s) : null, on = c ? responds(c) : a.annotated.includes(s), star = a.annotated.includes(s) ? ' ★' : '';
      let mid;
      if (c && on) mid = `<span style="color:${arrowCol(c)};width:22px">${arrow(c)}</span><span style="width:52px">${c.delay != null ? '+' + c.delay + ' s' : (c.rev ? '✎' : '')}</span><span style="width:16px;color:${c.rec === 'yes' ? C.back : C.ink}">${recMark(c)}</span>`;
      else mid = `<span style="width:90px;color:#B4B2A9">${c ? 'no response' : (on ? 'annotated' : '–')}</span>`;
      const sp = c ? spark(c, row.shade, row.nodist, SPW, rowH - 6) : '';
      return `<div class="srow${on ? '' : ' off'}${s === st.s ? ' sel' : ''}" data-k="${k}" data-s="${s}" data-tile="1" style="height:${rowH}px"><b>${s}${star}</b>${mid}<span class="sp">${sp}</span></div>`;
    }).join('');
    const head = a.analysed ? `Affected sensors <span>in order of reaction · −5 to +15 min</span>` : `Annotated sensors <span>not analysed</span>`;
    const others = a.analysed ? '' : `<div class="cnote">Other sensors (curve only): ${S11.filter(s => !a.annotated.includes(s)).map(s =>
      `<span class="hit${s === st.s ? ' selchip' : ''}" data-k="${k}" data-s="${s}" data-tile="1" style="text-decoration:underline dotted">${s}</span>`).join(' · ')}</div>`;
    return `<div class="slist"><div class="shead">${head}</div>${rows}${others}</div>`;
  }
  function stripHTML() {
    const k = st.key, a = A[k];
    let order;
    if (a.analysed) {
      const on = S11.filter(s => responds(cell(k, s))).sort((x, y) => (cell(k, x).delay ?? 1e9) - (cell(k, y).delay ?? 1e9));
      order = on.concat(S11.filter(s => !on.includes(s)));
    } else order = a.annotated.concat(S11.filter(s => !a.annotated.includes(s)));
    const tiles = order.map(s => {
      const c = a.analysed ? cell(k, s) : null, on = c ? responds(c) : a.annotated.includes(s), star = a.annotated.includes(s) ? ' ★' : '';
      let r;
      if (c && on) r = `<span style="color:${arrowCol(c)}">${arrow(c)}</span><span>${c.delay != null ? '+' + c.delay + ' s' : (c.rev ? '✎' : '')}</span><span style="color:${c.rec === 'yes' ? C.back : C.ink}">${recMark(c)}</span>`;
      else if (c) r = `<span style="margin:auto">no response</span>`;
      else r = `<span style="margin:auto">${on ? 'annotated' : '–'}</span>`;
      return `<div class="tile${on ? '' : ' off'}${s === st.s ? ' sel' : ''}" data-k="${k}" data-s="${s}" data-tile="1"><b>${s}${star}</b><div class="r">${r}</div></div>`;
    }).join('');
    return `<div class="strip"><div class="lab">${a.analysed ? 'Affected sensors<br><span>in order of reaction</span>' : 'Sensors<br><span>not analysed</span>'}</div>${tiles}</div>`;
  }
  function factsHTML() {
    const k = st.key, a = A[k], s = st.s, c = a.analysed && S11.includes(s) ? cell(k, s) : null;
    const rows = [
      ['What', a.what || 'No documented disturbance'],
      ['Annotated effect', `${a.effect || '–'} (${a.annotated.join(', ')})`],
      ['Disturbance', a.pb ? `${a.pb} – ${a.pe}` : 'not documented'],
      ['Marked anomalous', `${a.first} – ${a.last}${a.n_iv > 1 ? ` · ${a.n_iv} marked periods` : ''}`],
      ['Sensor', `${s}: ${D.desc[s] || ''} (${unitTxt(s)})`]];
    if (a.analysed) {
      rows.push(['Response', describe(c, s, k)], ['Recovered', recovered(c)],
        ['This anomaly', `${a.n} of 11 sensors respond · ${a.na} annotated, ${a.n - a.na} additional`]);
    } else rows.push(['Response', 'not analysed']);
    let h = rows.map(([x, y]) => `<div class="k">${x}</div><div class="${x === 'What' || x === 'Annotated effect' ? 'clamp' : ''}" title="${esc(y)}">${esc(y)}</div>`).join('');
    if (c && c.rev) h += `<div class="note">✎ Checked by eye: ${esc(c.rev)}.</div>`;
    if (c && c.unc) h += `<div class="note">○ ${esc(c.unc)}</div>`;
    if (!a.analysed) h += `<div class="note">Not analysed: ${esc(a.reason)}</div>`;
    return `<div class="facts">${h}</div>`;
  }
  function chartSVG(w, h) {
    const k = st.key, a = A[k], s = st.s, op = a.op, whole = leaking(k) || st.cView === 'whole';
    const L = 46, R = 10, top = 14, bot = 30;
    const nr = (D.nrange[op] || {})[s];
    let series = [], xlab, marks = [], others = [], dist = null, band = null, backAt = null, gaps = [];
    if (!whole) {
      const W = D.win[k], t0 = W.t_on;
      const ys = W.y[s] || [];
      series.push({ pts: ys.map((v, i) => [(W.lo + i * W.step - t0) / 60, v]), col: C.up, lw: 1.3, name: 'anomalous run' });
      xlab = a.pb ? 'minutes from disturbance start' : 'minutes from start of the marked period';
      const off = (T0[op] - t0) / 60;
      a.iv.forEach(v => marks.push([v[0] + off, v[1] + off]));
      if (a.pb) dist = [0, (toSec(a.pe) - toSec(a.pb)) / 60];
      const c = a.analysed && S11.includes(s) ? cell(k, s) : null;
      if (c && c.tol != null) band = { c: c.line[0], k: c.line[1], tol: c.tol };
      if (c && c.back && responds(c)) backAt = (toSec(c.back) - t0) / 60;
    } else {
      xlab = 'minutes since start of recording';
      D.whole[op].forEach((r, i) => {
        const ys = r.y[s]; if (!ys) return;
        const anomRun = r.kind === 'anomalous';
        series.push({ pts: ys.map((v, j) => [j * r.step / 60, v]), col: anomRun ? C.up : (i > 1 ? '#888780' : C.grey), lw: anomRun ? 1.1 : 1.1, dash: !anomRun && i > 1 ? '4 3' : null, name: r.name, z: anomRun ? 2 : 1 });
        r.gaps.forEach(g => gaps.push(g));
      });
      series.sort((p, q2) => (p.z || 0) - (q2.z || 0));
      a.iv.forEach(v => marks.push(v));
      Object.values(A).filter(b => b.op === op && b.key !== k).forEach(b => b.iv.forEach(v => others.push([v[0], v[1], leaking(b.key) ? C.leak : C.red])));
    }
    const all = series.flatMap(p => p.pts.filter(v => v[1] != null));
    if (!all.length) return `<svg width="${w}" height="${h}">${txt(w / 2, h / 2, 'no data for this sensor', { a: 'middle', c: C.mut })}</svg>`;
    let x0 = Math.min(...all.map(v => v[0])), x1 = Math.max(...all.map(v => v[0]));
    let y0 = Math.min(...all.map(v => v[1])), y1 = Math.max(...all.map(v => v[1]));
    if (nr && nr[0] != null) { y0 = Math.min(y0, nr[0]); y1 = Math.max(y1, nr[1]); }
    if (band) { [x0, x1].forEach(x => { const m = band.c + band.k * x * 60; y0 = Math.min(y0, m - band.tol); y1 = Math.max(y1, m + band.tol); }); }
    const pad = (y1 - y0 || 1) * 0.08; y0 -= pad; y1 += pad;
    const X = v => L + (v - x0) / (x1 - x0 || 1) * (w - L - R), Y = v => top + (y1 - v) / (y1 - y0) * (h - top - bot);
    const U = 'c' + (++UID);
    let o = `<svg width="${w}" height="${h}"><defs><pattern id="hatch${U}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#888780" stroke-width="1"/></pattern><clipPath id="clip${U}"><rect x="${L}" y="${top}" width="${w - L - R}" height="${h - top - bot}"/></clipPath></defs>`;
    if (nr && nr[0] != null && !whole) o += `<rect x="${L}" y="${Y(nr[1])}" width="${w - L - R}" height="${Y(nr[0]) - Y(nr[1])}" fill="#D3D1C7" opacity=".45"/>`;
    if (dist) o += `<rect x="${X(Math.max(x0, dist[0]))}" y="${top}" width="${X(Math.min(x1, dist[1])) - X(Math.max(x0, dist[0]))}" height="${h - top - bot}" fill="${C.dist}" opacity=".25"/>`;
    gaps.forEach(g => { o += `<rect x="${X(g[0])}" y="${top}" width="${X(g[1]) - X(g[0])}" height="${h - top - bot}" fill="url(#hatch${U})" opacity=".5" data-help="gap"/>`; });
    if (band) {
      const up = [x0, x1].map(x => `${X(x)},${Y(band.c + band.k * x * 60 + band.tol)}`), dn = [x1, x0].map(x => `${X(x)},${Y(band.c + band.k * x * 60 - band.tol)}`);
      o += `<polygon points="${up.concat(dn).join(' ')}" fill="${C.pu}" opacity=".13" clip-path="url(#clip${U})"/>`;
    }
    // axes
    ticks(y0, y1, 4).forEach(v => { o += `<line x1="${L - 3}" x2="${L}" y1="${Y(v)}" y2="${Y(v)}" stroke="${C.grey}"/>` + txt(L - 5, Y(v) + 3, +v.toPrecision(4), { fs: 9.5, c: C.mut, a: 'end' }); });
    ticks(x0, x1, whole ? 8 : 7).forEach(v => { o += `<line x1="${X(v)}" x2="${X(v)}" y1="${h - bot}" y2="${h - bot + 3}" stroke="${C.grey}"/>` + txt(X(v), h - bot + 13, v, { fs: 9.5, c: C.mut, a: 'middle' }); });
    o += `<line x1="${L}" x2="${w - R}" y1="${h - bot}" y2="${h - bot}" stroke="${C.grey}"/><line x1="${L}" x2="${L}" y1="${top}" y2="${h - bot}" stroke="${C.grey}"/>`;
    o += txt((L + w - R) / 2, h - 3, xlab, { fs: 9.5, c: C.mut, a: 'middle' });
    o += `<text transform="translate(11,${(top + h - bot) / 2}) rotate(-90)" font-size="9.5" fill="${C.mut}" text-anchor="middle">${esc(s + (unit(s) ? ' (' + unit(s) + ')' : ' (unit not given)'))}</text>`;
    series.forEach(p => {
      let d = '', on = false;
      p.pts.forEach(([x, v]) => { if (v == null) { on = false; return; } d += (on ? 'L' : 'M') + X(x).toFixed(1) + ',' + Y(v).toFixed(1); on = true; });
      o += `<path d="${d}" fill="none" stroke="${p.col}" stroke-width="${p.lw}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ''} clip-path="url(#clip${U})"/>`;
    });
    others.forEach(m => { if (m[1] < x0 || m[0] > x1) return; o += `<rect x="${X(Math.max(x0, m[0]))}" y="${top - 8}" width="${Math.max(1.5, X(Math.min(x1, m[1])) - X(Math.max(x0, m[0])))}" height="3" fill="${m[2]}" opacity=".45"/>`; });
    marks.forEach(m => { if (m[1] < x0 || m[0] > x1) return; o += `<rect x="${X(Math.max(x0, m[0]))}" y="${top - 9}" width="${Math.max(1.5, X(Math.min(x1, m[1])) - X(Math.max(x0, m[0])))}" height="5" fill="${C.red}"/>`; });
    if (backAt != null && backAt <= x1) o += `<line x1="${X(backAt)}" x2="${X(backAt)}" y1="${top}" y2="${h - bot}" stroke="${C.back}" stroke-dasharray="4 3"/>` + txt(X(backAt) + 4, top + 10, '✓ back ' + cell(k, s).back, { fs: 9.5, c: C.back, halo: 1 });
    o += `<rect x="${L}" y="${top}" width="${w - L - R}" height="${h - top - bot}" fill="transparent" data-chart="1" data-x0="${x0}" data-x1="${x1}" data-l="${L}" data-r="${R}" data-w="${w}"/>`;
    CH = { series, whole, x0, x1, L, R, w, k, s };
    return o + '</svg>';
  }
  let CH = null, UID = 0, SPW = 150;
  function chartLegend() {
    const k = st.key, whole = leaking(k) || st.cView === 'whole';
    const it = [[`<i style="width:14px;height:5px;background:${C.red}"></i>marked anomalous`, '']];
    if (!whole) {
      if (A[k].pb) it.push([`<i style="width:12px;height:9px;background:${C.dist};opacity:.4"></i>disturbance`, '']);
      it.push([`<i style="width:14px;border-top:1.5px solid ${C.up}"></i>anomalous run`, ''], [`<i style="width:12px;height:9px;background:linear-gradient(90deg,#D6DEE8 50%,#D3D1C7 50%)"></i>bands`, 'bands']);
    } else {
      it.push([`<i style="width:14px;border-top:1.5px solid ${C.up}"></i>anomalous run`, ''], [`<i style="width:14px;border-top:1.5px solid ${C.grey}"></i>normal run${A[k].op === 'OP31' ? ' 001 (dashed: 002)' : ''}`, '']);
      if (A[k].op === 'OP18') it.push([`<i style="width:12px;height:9px;background:repeating-linear-gradient(45deg,#888780 0 1px,#fff 1px 4px);border:1px solid #888780"></i>filled gap`, 'gap']);
      it.push([`<i style="width:14px;height:3px;background:${C.red};opacity:.45"></i>other anomalies in this run`, '']);
      if (leaking(k)) it.push([`<span style="color:${C.mut}">leaking valve: shown over the whole recording</span>`, '']);
    }
    return `<div class="legend" style="margin:2px 0 0 0">${it.map(([h, hk]) => `<span>${h}${hk ? ' ' + q(hk) : ''}</span>`).join('')}</div>`;
  }
  function renderC(titleEl, el, w, h) {
    cTitle(titleEl);
    const avail = h - 30;
    if (w >= 820) {   // wide: chart on the left over the full height; facts and the sensor list on the right
      el.innerHTML = `<div class="cwrap"><div class="cleft">${chartLegend()}<div id="chartBox"></div></div><div class="cright">${factsHTML()}<div id="slBox"></div></div></div>`;
      const left = el.querySelector('.cleft'), facts = el.querySelector('.facts');
      const leg = left.querySelector('.legend').offsetHeight;
      el.querySelector('#chartBox').innerHTML = chartSVG(left.clientWidth, Math.max(200, avail - leg - 8));
      const nRows = A[st.key].analysed ? 11 : A[st.key].annotated.length + 2;
      const rowH = Math.max(16, Math.min(40, Math.floor((avail - facts.offsetHeight - 34) / nRows)));
      SPW = Math.max(150, el.querySelector('.cright').clientWidth - 230);
      el.querySelector('#slBox').innerHTML = sensorListHTML(rowH);
    } else {          // narrow: tiles, chart, facts stacked
      el.innerHTML = `<div class="cwrap stack"><div class="cleft">${stripHTML()}${chartLegend()}<div id="chartBox"></div></div><div class="cright">${factsHTML()}</div></div>`;
      const left = el.querySelector('.cleft'), right = el.querySelector('.cright');
      const used = left.querySelector('.strip').offsetHeight + left.querySelector('.legend').offsetHeight + right.offsetHeight + 14;
      el.querySelector('#chartBox').innerHTML = chartSVG(w - 18, Math.max(150, avail - used));
    }
  }

  // ------------------------------------------------------------------ header: view switch and key numbers
  const MC = { Ridge: '#1F4E79', LSTM: '#E07A3F' };            // model colours: navy and orange
  const MODELS = DET ? DET.models : [];
  const ratio = (op, m, i, s) => DET.ops[op].m[m].ratio[i][DET.sensors.indexOf(s)];   // stored in the starter's sensor order
  const f3 = x => (x == null ? '–' : (+x).toFixed(3));
  const akey = (op, id) => `${op}OP0${op.slice(2)}TA001${id}`;   // 'OP18','A002' -> key of the anomaly in A-C
  function renderHeader() {
    document.getElementById('vsw').innerHTML = DET ? `<span class="seg vseg"><button data-view="anom" class="${st.view === 'anom' ? 'on' : ''}" title="annotated anomalies and how the sensors responded">Sensor responses</button><button data-view="det" class="${st.view === 'det' ? 'on' : ''}" title="which events two forecasting models detect, and when">Model detection</button></span>` : '';
    if (st.view !== 'det') { document.getElementById('kpis').innerHTML = KPI_A; return; }
    const av = DET.avg, nev = av.Ridge.events;
    document.getElementById('kpis').innerHTML = `
      <div class="kpi"><div class="v">2</div><div class="l">forecasting models ${q('dmodels')}</div><div class="d">Ridge · LSTM</div></div>
      <div class="kpi"><div class="v">${nev}</div><div class="l">transient events ${q('dtruth')}</div><div class="d">scored · 6 operating points</div></div>
      <div class="kpi"><div class="v">${f3(av.Ridge.mae_s)} · ${f3(av.LSTM.mae_s)}</div><div class="l">forecast MAE ${q('dmae')}</div><div class="d">last value repeated: ${f3(av.persistence_mae)}</div></div>
      <div class="kpi"><div class="v">${f3(av.Ridge.F1)} · ${f3(av.LSTM.F1)}</div><div class="l">detection F1 ${q('df1')}</div><div class="d">flag every segment: ${f3(av.flag_all_F1)}</div></div>
      <div class="kpi"><div class="v">${av.Ridge.found} · ${av.LSTM.found}</div><div class="l">events found ${q('dev')}</div><div class="d">of ${nev} · Ridge · LSTM</div></div>`;
  }
  if (DET) Object.assign(HELP, {
    dmodels: (() => { const r = DET.configs.Ridge, l = DET.configs.LSTM; return `<h4>The two forecasting models</h4>Both read the last 180 s of all 11 sensors and forecast the next 30 s. Both learn the change from the last reading; the last reading is also an input. Trained separately for each operating point on its normal run, with one setting per model for all six.
      <table><tr><td><b>Ridge</b></td><td>linear model with penalty alpha = ${r.alpha}; history every ${r.step} s</td></tr>
      <tr><td><b>LSTM</b></td><td>recurrent network, ${l.layers} layer of ${l.hidden} units; history every ${l.step} s; dropout ${l.dropout}; Adam, learning rate ${l.lr}, weight decay ${l.weight_decay}; absolute-error loss; ${l.epochs} epochs; forecast = average of 5 networks</td></tr></table>
      <div class="m">Settings chosen by 4-fold blocked cross-validation on the training windows only. OP18: the 38-min straight-line stretch of the normal run is left out.</div>`; })(),
    dtruth: `<h4>Ground truth</h4>A 30 s segment counts as anomalous if its last reading lies inside an annotated event of category <b>transient</b>. Recurrent and permanent anomalies and annotations without a category are shown hatched and are not scored; flags there count as false. Intervals that end before they begin are left out.`,
    dmae: `<h4>Forecast error (MAE)</h4>Mean absolute difference between forecast and measurement on the normal test windows (every 5th window of the normal run, not used for training). Shown here scaled by each sensor's spread and averaged over the 11 sensors, so that operating points can be compared; per sensor in original units in F.<br>About half of it is sensor noise that no model can forecast.`,
    df1: `<h4>Detection (precision, recall, F1)</h4>A segment is flagged when the forecast error of any sensor exceeds its threshold: the 99.9th percentile of that model's errors on the normal test windows.<br><b>Precision</b>: flagged segments that lie inside an event. <b>Recall</b>: event segments that are flagged. <b>F1</b>: their harmonic mean.<br>Reference: flagging every segment gives recall 1 and precision = share of event segments.`,
    dev: `<h4>Events found</h4>An event counts as found if at least one segment ending inside it is flagged. Delay = time from the event start to the end of the first flagged segment (resolution 30 s).`,
    dlanes: `<h4>Reading D</h4><table>
      <tr><td>curve</td><td>the selected sensor in the anomalous run (every 6 s); band = normal run, 1st–99th percentile</td></tr>
      <tr><td><span style="color:#C8414B">■</span></td><td>transient event (scored); hatched grey = other annotation (not scored)</td></tr>
      <tr><td>● </td><td>flagged segment inside an event, drawn at its last reading; ringed = first detection of the event</td></tr>
      <tr><td>○</td><td>continues after event: flagged without a break since a detection inside an event</td></tr>
      <tr><td>×</td><td>potential false detection</td></tr>
      <tr><td>missed</td><td>event with no flagged segment</td></tr></table>`,
  });

  // ------------------------------------------------------------------ classification of flagged segments (slide terms)
  function classify(op, model) {
    const o = DET.ops[op], f = o.m[model].flag, t = o.truth, out = new Array(f.length).fill(null);
    const firstSeen = new Set();
    for (let i = 0; i < f.length; i++) {
      if (!f[i]) continue;
      if (t[i]) {
        const ev = o.events.find(e => o.seg_end[i] >= e.b && o.seg_end[i] <= e.e), id = ev ? ev.id : '';
        out[i] = firstSeen.has(id) ? 'in' : 'first'; firstSeen.add(id);
      } else {
        let j = i - 1; while (j >= 0 && f[j] && !t[j]) j--;
        out[i] = j >= 0 && f[j] && t[j] ? 'after' : 'false';
      }
    }
    return out;
  }
  const WORD = { first: 'first detection of the event', in: 'inside the event', after: 'continues after event', false: 'potential false detection' };
  function segEvent(op, i) {
    const o = DET.ops[op], t = o.seg_end[i];
    const e = o.events.find(e => t >= e.b && t <= e.e); if (e) return { id: e.id, scored: true };
    const n = o.not_scored.find(e => t >= e.b && t <= e.e); return n ? { id: n.id, scored: false, why: n.why } : null;
  }
  function defaultSeg(op, id) {
    const o = DET.ops[op], cl = classify(op, 'Ridge'), cl2 = classify(op, 'LSTM');
    const ev = o.events.find(e => e.id === id) || o.events[0];
    let i = o.seg_end.findIndex((t, k) => t >= ev.b && t <= ev.e && (cl[k] || cl2[k]));
    if (i < 0) i = o.seg_end.findIndex(t => t >= ev.b);
    return Math.max(0, i);
  }
  function topSensor(op, i) {
    const top = s => Math.max(ratio(op, 'Ridge', i, s), ratio(op, 'LSTM', i, s));
    return S11.reduce((b, s) => top(s) > top(b) ? s : b, S11[0]);
  }
  function enterDet() {
    const a = A[st.key];
    if (!st.dop) { st.dop = a.op; st.dseg = null; }
    if (st.dseg == null) {
      const ev = DET.ops[st.dop].events.find(e => e.id === a.id && a.op === st.dop);
      st.dseg = defaultSeg(st.dop, ev ? ev.id : null);
    }
    if (!st.dsens) st.dsens = eventSensor(st.dop, st.dseg) || topSensor(st.dop, st.dseg);
  }
  function eventSensor(op, i) {   // the annotated sensor of the event the segment lies in (if it is one of the 11)
    const e = segEvent(op, i), a = e && A[akey(op, e.id)];
    return a && S11.includes(a.main) ? a.main : null;
  }
  function setOp(op) { st.dop = op; st.dseg = defaultSeg(op, null); st.dsens = eventSensor(op, st.dseg) || topSensor(op, st.dseg); }

  // ------------------------------------------------------------------ D: detection timeline
  function renderDet() {
    enterDet();
    const avail = LAY.avail, dH = Math.round(avail * 0.5), rH = avail - dH, W = LAY.W, eW = Math.round((W - 6) * 0.36);
    document.getElementById('pD').style.height = dH + 'px';
    document.getElementById('rowD').style.height = rH + 'px';
    document.getElementById('pE').style.width = eW + 'px';
    document.getElementById('pF').style.width = (W - 6 - eW) + 'px';
    renderD(W - 2, dH - 28); renderE(eW - 2, rH - 28); renderF(W - 6 - eW - 2, rH - 28);
  }
  const uniq = list => list.filter((e, i) => list.findIndex(f => f.id === e.id && f.b === e.b && f.e === e.e) === i);   // annotation files list a period once per sensor
  function renderD(w, h) {
    h -= 16;   // legend row
    const op = st.dop, o0 = DET.ops[op], o = Object.assign({}, o0, { events: uniq(o0.events), not_scored: uniq(o0.not_scored) });
    const opBtns = OPS.map(p => `<button data-dop="${p}" class="${p === op ? 'on' : ''}">${p}</button>`).join('');
    const sOpts = S11.map(s => `<option value="${s}"${s === st.dsens ? ' selected' : ''}>${s}</option>`).join('');
    document.getElementById('Dtitle').innerHTML = `<span class="letter">D</span><span class="pname">Detection timeline</span>
      <span class="seg">${opBtns}</span><span class="pmeta">sensor <select id="dsens" class="dsel">${sOpts}</select></span>
      <span class="hint">click a dot for the details in F · click an event to see its sensor responses ${q('dlanes')}</span>`;
    const run = D.whole[op][0], s = st.dsens, ys = run.y[s], t0 = run.t0, step = run.step;
    const L = 92, R = 14, top = 6, bot = 20;
    const X = t => L + (t - o.t0) / (o.t1 - o.t0) * (w - L - R);
    const laneH = 20, lanes = 3, chartH = h - top - bot - lanes * laneH - 10;
    const vals = ys.filter(v => v != null), nr = D.nrange[op] && D.nrange[op][s];
    let y0 = Math.min(...vals, nr ? nr[0] : Infinity), y1 = Math.max(...vals, nr ? nr[1] : -Infinity);
    const pad = (y1 - y0) * 0.06 || 1; y0 -= pad; y1 += pad;
    const Y = v => top + (y1 - v) / (y1 - y0) * chartH;
    const U = 'd' + (++UID);
    let g = `<svg width="${w}" height="${h}"><defs><pattern id="hd${U}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#AAB4BE" stroke-width="1.2"/></pattern></defs>`;
    const bottom = h - bot;
    // event shading over all lanes
    o.events.forEach(e => { g += `<rect x="${X(e.b)}" y="${top}" width="${Math.max(1.5, X(e.e + 1) - X(e.b))}" height="${bottom - top}" fill="${C.red}" opacity=".09"/>`; });
    // sensor curve and normal band
    if (nr) g += `<rect x="${L}" y="${Y(nr[1])}" width="${w - L - R}" height="${Math.max(1, Y(nr[0]) - Y(nr[1]))}" fill="#E8E6DF" opacity=".7"/>`;
    ticks(y0, y1, 3).forEach(v => { g += `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${C.line}" stroke-width=".6"/>` + txt(L - 4, Y(v) + 3, (+v).toPrecision(4).replace(/\.?0+$/, ''), { a: 'end', fs: 9.5, c: C.mut }); });
    let path = '', pen = false;
    ys.forEach((v, k) => { if (v == null) { pen = false; return; } const x = X(t0 + k * step); path += `${pen ? 'L' : 'M'}${x.toFixed(1)},${Y(v).toFixed(1)}`; pen = true; });
    g += `<path d="${path}" fill="none" stroke="${C.ink}" stroke-width="1"/>`;
    g += txt(4, top + 10, s, { w: 700, fs: 11 }) + txt(4, top + 23, unit(s) || '', { fs: 9.5, c: C.mut });
    // lanes
    const laneY = k => top + chartH + 10 + k * laneH;
    g += txt(4, laneY(0) + 13, 'Annotation', { fs: 10.5 });
    o.not_scored.forEach(e => { g += `<rect x="${X(e.b)}" y="${laneY(0) + 4}" width="${Math.max(1.5, X(e.e + 1) - X(e.b))}" height="11" fill="url(#hd${U})" stroke="#AAB4BE" stroke-width=".6"><title>${e.id} · ${e.why.replace('category', '')} · not scored</title></rect>`; });
    const seen = new Set();
    o.events.forEach(e => {
      g += `<rect class="hit" data-goto="${akey(op, e.id)}" x="${X(e.b)}" y="${laneY(0) + 4}" width="${Math.max(2, X(e.e + 1) - X(e.b))}" height="11" fill="${C.red}"/>`;
      if (!seen.has(e.id)) { g += txt(X(e.b), laneY(0) + 2, e.id, { fs: 9, c: C.red, attr: ` data-goto="${akey(op, e.id)}" class="hit"` }); seen.add(e.id); }
    });
    MODELS.forEach((m, k) => {
      const yy = laneY(k + 1) + 10, cl = classify(op, m), col = MC[m];
      g += txt(4, yy + 3.5, m, { fs: 10.5, w: 700, c: col });
      g += `<line x1="${L}" x2="${w - R}" y1="${yy}" y2="${yy}" stroke="${C.line}" stroke-width=".6"/>`;
      cl.forEach((c, i) => {
        if (!c) return;
        const x = X(o.seg_end[i]), sel = i === st.dseg ? ' stroke-width="2.2"' : '';
        const da = ` data-dseg="${i}" data-dm="${m}" class="hit"`;
        if (c === 'false') g += `<path d="M${x - 3},${yy - 3}L${x + 3},${yy + 3}M${x - 3},${yy + 3}L${x + 3},${yy - 3}" stroke="${col}" stroke-width="1.4"/><rect x="${x - 4}" y="${yy - 5}" width="8" height="10" fill="transparent"${da}/>`;
        else if (c === 'after') g += `<circle cx="${x}" cy="${yy}" r="3.2" fill="#fff" stroke="${col}" stroke-width="1.3"${da}/>`;
        else g += `<circle cx="${x}" cy="${yy}" r="${c === 'first' ? 4.4 : 3.2}" fill="${col}"${c === 'first' ? ` stroke="${C.ink}" stroke-width="1.4"` : ''}${da}/>`;
      });
      o.m[m].ev.filter(e => e.segments > 0 && !e.detected).forEach(e => {
        const ev = o.events.find(x => x.id === e.event);
        g += txt(X(ev.b), yy + 4, 'missed', { fs: 9.5, c: C.red, w: 700, halo: 1 });
      });
    });
    // selected segment
    const xs = X(o.seg_end[st.dseg]);
    g += `<line x1="${xs}" x2="${xs}" y1="${top}" y2="${bottom}" stroke="${C.ink}" stroke-width="1" stroke-dasharray="3 2"/>`;
    // time axis
    const span = o.t1 - o.t0, stepT = span > 9000 ? 1800 : span > 4000 ? 900 : 600;
    for (let t = Math.ceil(o.t0 / stepT) * stepT; t <= o.t1; t += stepT) g += `<line x1="${X(t)}" x2="${X(t)}" y1="${bottom}" y2="${bottom + 3}" stroke="${C.mut}"/>` + txt(X(t), bottom + 13, hms(t).slice(0, 5), { a: 'middle', fs: 9.5, c: C.mut });
    g += `<rect data-dtl="1" x="${L}" y="${top}" width="${w - L - R}" height="${chartH}" fill="transparent"/>`;
    DTL = { op, L, R, w, x0: o.t0, x1: o.t1 };
    const leg = `<div class="legend" style="height:16px;padding-left:${L}px">
      <span><i style="width:14px;height:8px;background:${C.red};opacity:.85"></i>transient event (scored)</span>
      <span><i style="width:14px;height:8px;background:repeating-linear-gradient(45deg,#AAB4BE 0 1px,#fff 1px 4px);border:1px solid #AAB4BE"></i>other annotation (not scored)</span>
      <span>● inside event</span><span>◉ first detection</span><span>○ continues after event</span><span>× potential false detection</span>
      <span><i style="width:14px;height:8px;background:#E8E6DF"></i>normal run 1–99 %</span></div>`;
    document.getElementById('Dbody').innerHTML = leg + g + '</svg>';
  }
  let DTL = null;

  // ------------------------------------------------------------------ E: scores by operating point
  function renderE(w, h) {
    const metric = st.dmetric;
    document.getElementById('Etitle').innerHTML = `<span class="letter">E</span><span class="pname">Scores by operating point</span>
      <span class="seg">${[['F1', 'F1'], ['MAE', 'forecast MAE'], ['EV', 'events found']].map(([k, l]) => `<button data-dmetric="${k}" class="${metric === k ? 'on' : ''}">${l}</button>`).join('')}</span>`;
    const rows = OPS.concat(['avg']), L = 52, R = 50, top = 22, bot = 18;
    const rh = (h - top - bot) / rows.length, bw = Math.min(9, rh / 3.2);
    let xmax = metric === 'F1' ? 1 : metric === 'MAE' ? 0.8 : 1;
    const X = v => L + v / xmax * (w - L - R);
    let g = `<svg width="${w}" height="${h}">`;
    const refLab = metric === 'F1' ? 'flag every segment' : metric === 'MAE' ? 'last value repeated' : '';
    g += `<line x1="${L}" x2="${L}" y1="${top - 4}" y2="${h - bot}" stroke="${C.mut}"/>`;
    ticks(0, xmax, 4).forEach(v => { g += `<line x1="${X(v)}" x2="${X(v)}" y1="${top - 4}" y2="${h - bot}" stroke="${C.line}" stroke-width=".6"/>` + txt(X(v), h - 5, metric === 'EV' ? Math.round(v * 100) + ' %' : v, { a: 'middle', fs: 9.5, c: C.mut }); });
    g += `<g font-size="10">` + MODELS.map((m, k) => `<rect x="${L + k * 70}" y="6" width="10" height="8" fill="${MC[m]}"/>` + txt(L + 14 + k * 70, 13.5, m, { fs: 10 })).join('') +
      (refLab ? `<line x1="${L + 148}" x2="${L + 148}" y1="4" y2="16" stroke="${C.ink}" stroke-width="1.6"/>` + txt(L + 154, 13.5, refLab, { fs: 10 }) : '') + '</g>';
    rows.forEach((op, r) => {
      const yc = top + r * rh + rh / 2, isAvg = op === 'avg', o = isAvg ? null : DET.ops[op];
      if (!isAvg && op === st.dop) g += `<rect x="0" y="${top + r * rh}" width="${w}" height="${rh}" fill="${C.sel}"/>`;
      if (isAvg) g += `<line x1="0" x2="${w}" y1="${top + r * rh}" y2="${top + r * rh}" stroke="${C.line}"/>`;
      g += txt(4, yc + 4, isAvg ? 'average' : op, { fs: 11, w: isAvg ? 400 : 700 });
      let ref = null;
      const r0 = isAvg ? (metric === 'F1' ? DET.avg.flag_all_F1 : metric === 'MAE' ? DET.avg.persistence_mae : null) : (metric === 'F1' ? o.flag_all_F1 : metric === 'MAE' ? o.persistence_mae : null);
      const refX = r0 == null ? 0 : X(r0) + 1;   // value labels start after the reference tick
      MODELS.forEach((m, k) => {
        let v, lab;
        if (isAvg) { const a = DET.avg[m]; v = metric === 'F1' ? a.F1 : metric === 'MAE' ? a.mae_s : a.found / a.events; lab = metric === 'EV' ? `${a.found}/${a.events}` : f3(v); }
        else { const mm = o.m[m]; const ev = mm.ev.filter(e => e.segments > 0); const fd = ev.filter(e => e.detected).length;
          v = metric === 'F1' ? mm.F1 : metric === 'MAE' ? mm.mae_s : fd / ev.length; lab = metric === 'EV' ? `${fd}/${ev.length}` : f3(v); }
        const y = yc - bw - 1 + k * (bw + 2);
        g += `<rect x="${L}" y="${y}" width="${Math.max(0.5, X(Math.min(v, xmax)) - L)}" height="${bw}" fill="${MC[m]}"${isAvg ? '' : ` data-eop="${op}" data-em="${m}" class="hit"`}/>`;
        g += txt(Math.max(X(Math.min(v, xmax)), refX) + 4, y + bw - 1, lab, { fs: 9.5, c: C.ink });
      });
      ref = isAvg ? (metric === 'F1' ? DET.avg.flag_all_F1 : metric === 'MAE' ? DET.avg.persistence_mae : null) : (metric === 'F1' ? o.flag_all_F1 : metric === 'MAE' ? o.persistence_mae : null);
      if (ref != null) g += `<line x1="${X(ref)}" x2="${X(ref)}" y1="${yc - bw - 4}" y2="${yc + bw + 3}" stroke="${C.ink}" stroke-width="1.6"/>`;
      if (!isAvg) g += `<rect data-dop="${op}" x="0" y="${top + r * rh}" width="${L - 4}" height="${rh}" fill="transparent" class="hit"/>`;
    });
    document.getElementById('Ebody').innerHTML = g + '</svg>';
  }

  // ------------------------------------------------------------------ F: one segment in detail
  function renderF(w, h) {
    const op = st.dop, o = DET.ops[op], i = st.dseg, tEnd = o.seg_end[i], tStart = tEnd - 29, ev = segEvent(op, i);
    const place = ev ? (ev.scored ? `inside event ${ev.id}` : `inside ${ev.id} (${ev.why.replace('category ', '')}, not scored)`) : 'outside the annotated events';
    const verdict = MODELS.map(m => { const c = classify(op, m)[i]; return `<b style="color:${MC[m]}">${m}</b> ${c ? WORD[c] : 'not flagged'}`; }).join(' · ');
    document.getElementById('Ftitle').innerHTML = `<span class="letter">F</span><span class="pname">Segment ${hms(tStart)}–${hms(tEnd)}</span><span class="pmeta">${op} · ${place} · ${verdict}</span>
      <span class="hint"><button class="btn" data-dstep="-1">◀</button> <button class="btn" data-dstep="1">▶</button> (← →)</span>`;
    // left: score / threshold per sensor, both models
    const lw = Math.round(w * 0.42), L = 64, R = 34, top = 18, bot = 18, rh = (h - top - bot) / S11.length, bh = Math.min(6, rh / 2.6);
    const lo = 0.05, hi = 50, X = v => L + (Math.log10(Math.max(lo, Math.min(hi, v))) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) * (lw - L - R);
    const evA = ev && A[akey(op, ev.id)], annS = evA ? evA.annotated : [];   // sensors listed in the annotation file for this event
    let g = `<svg width="${lw}" height="${h}">` + txt(L, 11, 'forecast error / threshold (log)' + (annS.length ? ' · ★ annotated sensor' : ''), { fs: 10, c: C.mut });
    [0.1, 1, 10].forEach(v => { g += `<line x1="${X(v)}" x2="${X(v)}" y1="${top}" y2="${h - bot}" stroke="${v === 1 ? C.ink : C.line}" stroke-width="${v === 1 ? 1.2 : .6}"${v === 1 ? ' stroke-dasharray="3 2"' : ''}/>` + txt(X(v), h - 5, v === 1 ? '1 = threshold' : v, { a: 'middle', fs: 9.5, c: C.mut }); });
    S11.forEach((s, j) => {
      const y = top + j * rh, over = MODELS.some(m => ratio(op, m, i, s) > 1);
      if (s === st.dsens) g += `<rect x="0" y="${y}" width="${lw}" height="${rh}" fill="${C.sel}"/>`;
      g += `<rect data-dsens="${s}" x="0" y="${y}" width="${lw}" height="${rh}" fill="transparent" class="hit"/>`;
      g += txt(4, y + rh / 2 + 3.5, s + (annS.includes(s) ? ' ★' : ''), { fs: 10.5, w: over ? 700 : 400, attr: ` data-dsens="${s}" class="hit"` });
      MODELS.forEach((m, k) => {
        const v = ratio(op, m, i, s), yb = y + rh / 2 - bh - 0.5 + k * (bh + 1);
        g += `<rect x="${L}" y="${yb}" width="${Math.max(0.5, X(v) - L)}" height="${bh}" fill="${MC[m]}" opacity="${v > 1 ? 1 : .45}" data-dsens="${s}" class="hit"/>`;
        if (v > 1) g += txt(X(v) + 2, yb + bh, v.toFixed(1) + '×', { fs: 9, c: MC[m] });
      });
    });
    g += '</svg>';
    // right: measured vs both forecasts for the selected sensor
    const rw = w - lw - 10, s = st.dsens, j = S11.indexOf(s), run = D.whole[op][0];
    const a0 = tEnd - 209 - 60, a1 = tEnd + 60;
    const pts = []; for (let t = Math.ceil((a0 - run.t0) / run.step) * run.step + run.t0; t <= a1; t += run.step) { const v = run.y[s][(t - run.t0) / run.step]; if (v != null) pts.push([t, v]); }
    const fcs = MODELS.map(m => o.m[m].fc[s][i].map((v, k) => [tStart + k * 6, v]));
    const all = pts.map(p => p[1]).concat(...fcs.map(f => f.map(p => p[1])));
    let y0 = Math.min(...all), y1 = Math.max(...all); const pad = (y1 - y0) * 0.08 || 0.01; y0 -= pad; y1 += pad;
    const L2 = 46, R2 = 8, t2 = 18, b2 = 30;
    const X2 = t => L2 + (t - a0) / (a1 - a0) * (rw - L2 - R2), Y2 = v => t2 + (y1 - v) / (y1 - y0) * (h - t2 - b2);
    let c = `<svg width="${rw}" height="${h}">`;
    c += `<rect x="${X2(tEnd - 209)}" y="${t2}" width="${X2(tStart) - X2(tEnd - 209)}" height="${h - t2 - b2}" fill="${C.bg}"/>`;
    c += `<rect x="${X2(tStart)}" y="${t2}" width="${X2(tEnd + 1) - X2(tStart)}" height="${h - t2 - b2}" fill="${C.sel}" stroke="${C.pu}" stroke-width=".6"/>`;
    c += txt(X2(tEnd - 209) + 3, t2 + 10, 'history 180 s', { fs: 9.5, c: C.mut }) + txt(X2(tStart) + 2, t2 + 10, 'forecast', { fs: 9.5, c: C.mut });
    ticks(y0, y1, 4).forEach(v => { c += `<line x1="${L2}" x2="${rw - R2}" y1="${Y2(v)}" y2="${Y2(v)}" stroke="${C.line}" stroke-width=".6"/>` + txt(L2 - 4, Y2(v) + 3, (+v).toPrecision(4).replace(/\.?0+$/, ''), { a: 'end', fs: 9.5, c: C.mut }); });
    c += `<path d="${pts.map((p, k) => `${k ? 'L' : 'M'}${X2(p[0]).toFixed(1)},${Y2(p[1]).toFixed(1)}`).join('')}" fill="none" stroke="${C.ink}" stroke-width="1.2"/>`;
    fcs.forEach((f, k) => { c += `<path d="${f.map((p, q2) => `${q2 ? 'L' : 'M'}${X2(p[0]).toFixed(1)},${Y2(p[1]).toFixed(1)}`).join('')}" fill="none" stroke="${MC[MODELS[k]]}" stroke-width="1.8" stroke-dasharray="4 2"/>`; });
    [tEnd - 209, tStart, tEnd + 1].forEach(t => { c += txt(X2(t), h - b2 + 12, hms(t), { a: 'middle', fs: 9, c: C.mut }); });
    c += txt(L2, 11, `${s} · ${unit(s) || 'no unit given'} · measured (every 6 s) and 30 s forecasts`, { fs: 10, c: C.mut });
    const info = MODELS.map(m => { const r = ratio(op, m, i, s), th = o.m[m].thr[s]; return `<span style="color:${MC[m]}"><b>${m}</b></span> error ${num(r * th)} · threshold ${num(th)} ${unit(s)}`; }).join(' &nbsp; ');
    c += `<foreignObject x="${L2}" y="${h - 16}" width="${rw - L2}" height="16"><div xmlns="http://www.w3.org/1999/xhtml" style="font-size:10.5px;white-space:nowrap">${info}</div></foreignObject>`;
    document.getElementById('Fbody').innerHTML = `<div style="display:flex;gap:10px">${g}${c}</svg></div>`;
  }
  function stepSeg(d) {
    const o = DET.ops[st.dop], n = o.seg_end.length;
    const flagged = i => MODELS.some(m => o.m[m].flag[i]);
    let i = st.dseg; do { i += d; } while (i >= 0 && i < n && !flagged(i));
    if (i >= 0 && i < n) { st.dseg = i; render(); }
  }
  function tipSeg(i, m) {
    const op = st.dop, o = DET.ops[op], c = classify(op, m)[i];
    const ev = segEvent(op, i), ann = ev && A[akey(op, ev.id)] ? A[akey(op, ev.id)].annotated : [];
    const star = s => ann.includes(s) ? ' ★' : '';
    const overS = S11.filter(s => ratio(op, m, i, s) > 1).map(s => `${s}${star(s)} ${ratio(op, m, i, s).toFixed(1)}×`).join(', ');
    return `<h4 style="color:${MC[m]}">${m} · segment ending ${hms(o.seg_end[i])}</h4>${WORD[c]}<br><span class="m">over threshold:</span> ${overS || '–'}${ann.length ? '<br><span class="m">★ annotated sensor of ' + ev.id + '</span>' : ''}<div class="m">click for the detail in F</div>`;
  }
  function tipE(op, m) {
    const mm = DET.ops[op].m[m], ev = mm.ev.filter(e => e.segments > 0);
    return `<h4 style="color:${MC[m]}">${op} · ${m}</h4><table><tr><td class="m">forecast MAE</td><td>${f3(mm.mae_s)} (RMSE ${f3(mm.rmse_s)})</td></tr>
      <tr><td class="m">precision · recall · F1</td><td>${f3(mm.P)} · ${f3(mm.R)} · ${f3(mm.F1)}</td></tr><tr><td class="m">flagged in / outside events</td><td>${mm.TP} / ${mm.FP} · missed ${mm.FN}</td></tr>
      <tr><td class="m">events</td><td>${ev.map(e => `${e.event}: ${e.detected ? e.delay_s + ' s' : 'missed'}`).join(' · ')}</td></tr></table>
      <div class="m">flag every segment: F1 ${f3(DET.ops[op].flag_all_F1)} · last value repeated: MAE ${f3(DET.ops[op].persistence_mae)}</div>`;
  }

  // ------------------------------------------------------------------ render all
  function render() {
    renderHeader();
    layout();
    if (st.view === 'det') return renderDet();
    renderA();
    if (st.focus === 'fullA') return;
    if (st.focus !== 'full') {
      const compact = st.focus === 'C';
      document.getElementById('Bmeta').style.display = compact ? 'none' : 'block';
      document.getElementById('Bbtn').innerHTML = compact ? '<button class="btn" data-focus="B" title="back to the overview (Esc)">⇱ enlarge</button>'
        : st.focus === 'fullB' ? '<span class="hint">click a cell for its detail</span> <button class="btn back" data-focus="B">← Back <span style="opacity:.7">(Esc)</span></button>'
        : '<span class="hint">click a cell for its detail</span> <button class="btn" data-focus="fullB">⇱ enlarge</button>';
      const bf = document.getElementById('Bfoot'); bf.innerHTML = footB(compact);
      const meta = compact ? 0 : document.getElementById('Bmeta').offsetHeight;
      renderB(document.getElementById('Bbody'), LAY.bW - 2, LAY.rowH - 28 - meta - bf.offsetHeight - 4, compact);
    }
    if (st.focus !== 'fullB') renderC(document.getElementById('Ctitle'), document.getElementById('Cbody'), LAY.cW - 2, LAY.rowH - 2);
  }

  // ------------------------------------------------------------------ tooltips
  const tip = document.getElementById('tip');
  function tipAnomaly(k) {
    const a = A[k];
    let rows = [['What', a.what || 'No documented disturbance'], ['Where', a.equipment || '–'], ['Annotated effect', `${a.effect || '–'} (${a.annotated.join(', ')})`],
      ['Disturbance', a.pb ? `${a.pb} – ${a.pe}` : 'not documented'], ['Marked', `${a.first} – ${a.last}${a.n_iv > 1 ? ` (${a.n_iv} periods)` : ''}`]];
    if (a.analysed) rows.push(['Responding', a.responders.map(s => s + (a.annotated.includes(s) ? ' ★' : '')).join(', ') + ` (${a.n} of 11)`], ['Back to normal', `${a.nb} of ${a.n}`]);
    else rows.push(['Not analysed', a.reason]);
    const same = Object.values(A).filter(b => b.key !== k && b.op === a.op && b.cat === 'none' && !b.analysed && JSON.stringify(b.iv) === JSON.stringify(a.iv));
    if (same.length && !a.analysed) rows.push(['Same period', same.map(b => b.id).join(', ') + ' (pick them in the “Not analysed” list under B)']);
    if (a.tail != null) rows.push(['Marked period ends', `${a.tail.toFixed(1)} min after the disturbance ended`]);
    return `<h4>${name(k)}${GROUP[k] ? ' · ' + GROUP[k] : ''}</h4><table>${rows.map(([x, y]) => `<tr><td class="m">${x}</td><td>${esc(y)}</td></tr>`).join('')}</table>`;
  }
  function tipCell(k, s) {
    const c = cell(k, s);
    if (c.kind === 'na') return `<h4>${name(k)} · ${s}${c.ann ? ' ★ annotated sensor' : ''}</h4>Not analysed: ${esc(A[k].reason)}<div class="m">grey = shape only, scaled to the cell · click for the curve</div>`;
    let h = `<h4>${name(k)} · ${s}${c.ann ? ' ★' : ''} · ${responds(c) ? (c.ann ? 'annotated response' : 'additional response') : (c.ann ? 'annotated sensor' : '')}</h4>${esc(describe(c, s, k))}`;
    if (responds(c) && c.kind !== 'spikes') h += `<br>${esc(recovered(c))}`;
    if (c.rev) h += `<br>✎ ${esc(c.rev)}`;
    if (c.unc) h += `<br>○ ${esc(c.unc)}`;
    return h + '<div class="m">click for the detail</div>';
  }
  function tipBar(s) {
    const b = D.bars[s];
    return `<h4>${s}</h4><div style="margin-bottom:4px">${esc(D.desc[s])} · ${esc(unit(s) || 'no unit given in the dataset')}</div><b>Responds in ${b.n} of 15</b> analysed anomalies<table><tr><td><span style="display:inline-block;width:10px;height:10px;background:${C.yes};vertical-align:-1px;margin-right:5px"></span>recovered</td><td>${b.yes}</td></tr><tr><td><span style="display:inline-block;width:10px;height:10px;background:${C.partly};vertical-align:-1px;margin-right:5px"></span>partly recovered</td><td>${b.partly}</td></tr><tr><td><span style="display:inline-block;width:10px;height:10px;background:${C.no};vertical-align:-1px;margin-right:5px"></span>not recovered</td><td>${b.no}</td></tr><tr><td><span style="display:inline-block;width:10px;height:10px;background:${C.spikes};vertical-align:-1px;margin-right:5px"></span>spikes only</td><td>${b.spikes}</td></tr><tr><td><span style="display:inline-block;width:10px;height:10px;background:${C.bg};border:1px solid #ccd;vertical-align:-1px;margin-right:5px"></span>no response</td><td>${15 - b.n}</td></tr><tr><td>★ annotated sensor</td><td>${b.star}</td></tr></table>`;
  }
  function showTip(html, ev) {
    tip.innerHTML = html; tip.style.display = 'block';
    const r = tip.getBoundingClientRect();
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + r.width > window.innerWidth - 4) x = ev.clientX - r.width - 10;
    if (y + r.height > window.innerHeight - 4) y = Math.max(4, ev.clientY - r.height - 10);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  document.addEventListener('mousemove', ev => {
    const t = ev.target;
    if (st.view === 'det') {
      if (t.dataset && t.dataset.dseg) return showTip(tipSeg(+t.dataset.dseg, t.dataset.dm), ev);
      if (t.dataset && t.dataset.eop) return showTip(tipE(t.dataset.eop, t.dataset.em), ev);
      if (t.dataset && t.dataset.goto) return showTip(tipAnomaly(t.dataset.goto) + '<div class="m">click to see its sensor responses</div>', ev);
      if (t.dataset && t.dataset.dtl && DTL) {
        const svg = t.ownerSVGElement.getBoundingClientRect(), tt = DTL.x0 + ((ev.clientX - svg.left) / LAY.F - DTL.L) / (DTL.w - DTL.L - DTL.R) * (DTL.x1 - DTL.x0);
        const run = D.whole[DTL.op][0], v = run.y[st.dsens][Math.round((tt - run.t0) / run.step)];
        return showTip(`<b>${st.dsens}</b> · ${hms(tt)}<br>${v == null ? '–' : (+v).toPrecision(5) + ' ' + esc(unit(st.dsens))}`, ev);
      }
      tip.style.display = 'none'; return;
    }
    if (t.dataset && t.dataset.nrow) {
      const [op, j] = t.dataset.nrow.split('|'), r = D.rec.find(x => x.op === op), n = r.normal[+j];
      return showTip(`<b>${op}</b> · normal run${r.normal.length > 1 ? ' ' + (+j + 1) : ''}: <b>${n.len.toFixed(1)} min</b><br><span class="m">anomalous run: ${r.anom_len.toFixed(1)} min</span>`, ev);
    }
    if (t.dataset && t.dataset.row) {
      const r = D.rec.find(x => x.op === t.dataset.row), box = t.getBoundingClientRect(), svg = t.ownerSVGElement.getBoundingClientRect();
      const L = 82, R = 118, w = svg.width / LAY.F, xmax = Math.max(...D.rec.map(r => Math.max(r.anom_len, ...r.normal.map(n => n.len))));
      const m = ((ev.clientX - svg.left) / LAY.F - L) / (w - L - R) * xmax;
      if (m >= 0 && m <= r.anom_len) return showTip(`<b>${r.op}</b> · anomalous run · ${hms(r.t0 + m * 60)} · minute ${m.toFixed(1)}`, ev);
    }
    if (t.dataset && t.dataset.chart && CH) {
      const svg = t.ownerSVGElement.getBoundingClientRect(), x = CH.x0 + ((ev.clientX - svg.left) / LAY.F - CH.L) / (CH.w - CH.L - CH.R) * (CH.x1 - CH.x0);
      const lines = CH.series.map(p => {
        let best = null, bd = 1e9; for (const v of p.pts) { const d = Math.abs(v[0] - x); if (d < bd && v[1] != null) { bd = d; best = v; } }
        return best && bd < 0.2 ? `${p.name}: <b>${(+best[1]).toPrecision(5)}</b> ${esc(unit(CH.s))}` : null;
      }).filter(Boolean);
      const a = A[CH.k], clock = CH.whole ? '' : ' · ' + hms(D.win[CH.k] ? D.win[CH.k].t_on + x * 60 : 0);
      return showTip(`<b>${CH.s}</b> · minute ${x.toFixed(1)}${clock}<br>${lines.join('<br>')}`, ev);
    }
    tip.style.display = 'none';
  });
  document.addEventListener('mouseleave', () => { tip.style.display = 'none'; });

  // ------------------------------------------------------------------ clicks and keys
  const ALLKEYS = ROWKEYS.concat(D.rows_na.map(r => r.key));
  function stepAnomaly(d) {
    const i = (ALLKEYS.indexOf(st.key) + d + ALLKEYS.length) % ALLKEYS.length, k = ALLKEYS[i];
    st.key = k; st.s = A[k].analysed && S11.includes(st.s) ? st.s : A[k].main; if (!A[k].analysed) st.showNA = true; render();
  }
  function select(k, s) {
    st.key = k;
    st.s = s || A[k].main;
    if (!A[k].analysed) st.showNA = true;
    render();
  }
  const pin = document.getElementById('pin');
  function openPin(html, ev) {
    pin.innerHTML = `<button class="pinx" title="close (Esc)">×</button>` + html; pin.style.display = 'block'; tip.style.display = 'none';
    const r = pin.getBoundingClientRect();
    let x = ev.clientX + 12, y = ev.clientY + 12;
    if (x + r.width > window.innerWidth - 4) x = Math.max(4, ev.clientX - r.width - 12);
    if (y + r.height > window.innerHeight - 4) y = Math.max(4, ev.clientY - r.height - 12);
    pin.style.left = x + 'px'; pin.style.top = y + 'px';
  }
  const closePin = () => { pin.style.display = 'none'; };
  document.addEventListener('click', ev => {
    const t = ev.target;
    if (t.closest('#pin')) { if (t.closest('.pinx')) closePin(); return; }
    closePin();
    const help = t.closest('[data-help]');
    if (help) { openPin(HELP[help.dataset.help] || '', ev); return; }
    const vb = t.closest('[data-view]');
    if (vb) { st.view = vb.dataset.view; if (st.view === 'det') { st.dop = A[st.key].op; st.dseg = null; st.dsens = null; } tip.style.display = 'none'; return render(); }
    if (st.view === 'det') {
      const go = t.closest('[data-goto]');
      if (go) { st.view = 'anom'; st.focus = 'C'; select(go.dataset.goto); return; }
      const dop = t.closest('[data-dop]'); if (dop) { setOp(dop.dataset.dop); return render(); }
      const eop = t.closest('[data-eop]'); if (eop) { setOp(eop.dataset.eop); return render(); }
      const ds = t.closest('[data-dseg]'); if (ds) { st.dseg = +ds.dataset.dseg; st.dsens = topSensor(st.dop, st.dseg); return render(); }
      const dsn = t.closest('[data-dsens]'); if (dsn) { st.dsens = dsn.dataset.dsens; return render(); }
      const dm = t.closest('[data-dmetric]'); if (dm) { st.dmetric = dm.dataset.dmetric; return render(); }
      const dst = t.closest('[data-dstep]'); if (dst) { stepSeg(+dst.dataset.dstep); return; }
      return;
    }
    const kl = t.closest('[data-kl]');
    if (kl) {   // row-end labels in A: the anomalies that are not analysed
      const ks = kl.dataset.kl.split(',');
      openPin(ks.length === 1 ? tipAnomaly(ks[0]) : `<h4>${A[ks[0]].op} · not analysed</h4><table>${ks.map(k => `<tr><td><b>${A[k].id}</b></td><td>${esc(A[k].effect || '')} (${A[k].annotated.join(', ')}) · marked ${A[k].first}–${A[k].last}<br><span class="m">${esc(A[k].reason)}</span></td></tr>`).join('')}</table>`, ev);
      return;
    }
    const bar = t.closest('[data-bar]');
    if (bar) { openPin(tipBar(bar.dataset.bar), ev); return; }
    const b = t.closest('button');
    if (b && b.dataset.aview) { st.aView = b.dataset.aview; return render(); }
    if (b && b.dataset.cview) { if (!b.disabled) { st.cView = b.dataset.cview; render(); } return; }
    if (b && b.dataset.step) { stepAnomaly(+b.dataset.step); return; }
    const tgl = t.closest('[data-togglena]');
    if (tgl) { st.showNA = !st.showNA; return render(); }
    if (b && b.dataset.focus) { st.focus = b.dataset.focus; tip.style.display = 'none'; return render(); }
    const op = t.closest('[data-op]');
    if (op) { st.op = st.op === op.dataset.op ? null : op.dataset.op; return render(); }
    const ce = t.closest('[data-k]');
    if (ce) {
      const inA = !!ce.closest('#pA');
      if (ce.closest('#pB') && (st.focus === 'B' || st.focus === 'fullB')) st.focus = 'C';
      select(ce.dataset.k, ce.dataset.s);
      if (inA) openPin(tipAnomaly(ce.dataset.k), ev);   // anomaly details in A: on click, not on hover
    }
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && pin.style.display === 'block') { closePin(); return; }
    if (st.view === 'det') { if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); stepSeg(ev.key === 'ArrowRight' ? 1 : -1); } return; }
    if (ev.key === 'Escape' && st.focus !== 'B') { st.focus = st.focus === 'full' ? 'C' : 'B'; return render(); }
    if (st.focus === 'fullA') return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); return stepAnomaly(ev.key === 'ArrowDown' ? 1 : -1); }
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
      const order = A[st.key].analysed ? sensorOrder(st.key) : A[st.key].annotated.concat(S11.filter(s => !A[st.key].annotated.includes(s)));
      let j = order.indexOf(st.s); j = Math.max(0, Math.min(order.length - 1, j + (ev.key === 'ArrowRight' ? 1 : -1)));
      ev.preventDefault(); st.s = order[j]; render();
    }
  });
  document.addEventListener('change', ev => { if (ev.target.id === 'dsens') { st.dsens = ev.target.value; render(); } });
  window.addEventListener('resize', render);
  render();
  window.__SW_STATE = st; window.__SW_RENDER = render;   // used by the automated tests
})();
