import { solve, STRATEGIES } from './solver.js';
import { GRAPHS, ORDER_PRESETS } from './graphs.js';
import { MapView, TreeView, COLOR_NAMES } from './views.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const AU = GRAPHS.australia;
const RGB = COLOR_NAMES.slice(0, 3);

const stepView = s => ({
  assignment: s.assignment,
  domains: s.domains,
  current: s.var,
  clash: s.type === 'conflict' ? s.with : null,
  wiped: s.type === 'prune' ? s.wiped : null,
  pruned: s.type === 'prune' ? s.pruned : [],
  tentative: (s.type === 'try' || s.type === 'conflict') ? { var: s.var, val: s.val } : null,
});
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

// ------------------------------------------------------------------ theme
(() => {
  const root = document.documentElement;
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch {}
  if (saved) root.dataset.theme = saved;
  $('.theme-toggle').addEventListener('click', () => {
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  });
})();

// ------------------------------------------------------------------ hero: the map colours itself
(() => {
  const view = new MapView($('#hero-map'), AU, { pips: false });
  const run = solve({ vars: AU.vars, neighbors: AU.neighbors, colors: RGB, order: ['WA', 'NT', 'Q', 'SA', 'NSW', 'V', 'T'], strategy: 'fixed' });
  const steps = run.steps.filter(s => ['try', 'conflict', 'assign', 'undo', 'solution'].includes(s.type));
  const msg = $('#hero-msg'), btn = $('#hero-pause');
  let i = 0, timer = null, playing = !reduceMotion;

  const show = () => { const s = steps[i]; view.render(stepView(s)); msg.textContent = cap(s.msg); };
  const tick = () => {
    show();
    const last = i === steps.length - 1;
    i = last ? 0 : i + 1;
    timer = setTimeout(tick, last ? 3200 : steps[i].type === 'conflict' ? 900 : 620);
  };
  const setPlaying = on => {
    playing = on;
    btn.textContent = on ? 'Pause' : 'Play';
    btn.setAttribute('aria-pressed', String(!on));
    clearTimeout(timer);
    if (on) tick();
  };
  btn.addEventListener('click', () => setPlaying(!playing));
  if (playing) setTimeout(tick, 500);
  else { i = steps.length - 1; show(); btn.textContent = 'Play'; }
})();

// ------------------------------------------------------------------ chapter 1: colour it yourself
// Interaction adapted from the group's live demo (live-demo.html).
(() => {
  const color = {};          // region -> colour
  let failed = {};           // region -> colours that clashed since the map last changed elsewhere
  let last = null;           // region changed most recently
  let open = null;           // region whose picker is open
  const msg = $('#play-msg'), picker = $('#picker'), stage = $('#play-stage');
  const view = new MapView($('#play-map'), AU, { pips: false, onPick: (v, e) => openPicker(v, e) });
  const clashes = (v, c) => AU.neighbors[v].filter(n => color[n] === c);
  const list = xs => xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1) : xs[0];
  const say = (text, cls = '') => { msg.textContent = text; msg.className = 'play-msg' + (cls ? ' is-' + cls : ''); };

  function draw() {
    const bad = AU.edges.filter(([x, y]) => color[x] && color[x] === color[y]);
    const dead = Object.keys(failed).find(k => failed[k].size === RGB.length && !color[k]) || null;
    view.render({ assignment: color, conflicts: [...new Set(bad.flat())], dead, selected: open });
    const n = Object.keys(color).length;
    $('#play-done').textContent = n;
    if (dead) {
      say(`Dead end: ${dead} has no colour left. Every colour clashes with a neighbour. Go back and change an earlier region. That's backtracking.`, 'dead');
    } else if (bad.length) {
      const focus = last && color[last] && clashes(last, color[last]).length ? last : bad[0][0];
      const others = clashes(focus, color[focus]);
      say(`Conflict: ${focus} is ${color[focus]}, but ${others.length > 1 ? 'its neighbours' : 'its neighbour'} ${list(others)} ${others.length > 1 ? 'are' : 'is'} ${color[focus]} too. Change a colour.`, 'bad');
    } else if (n === AU.vars.length) {
      say('Solved. Every region has a colour, and no neighbours match.', 'ok');
    } else {
      say(n ? 'No conflicts so far. Pick the next region.' : 'Click a region to choose its colour.');
    }
  }

  function openPicker(v, e) {
    open = v;
    $('#picker-name').textContent = `${AU.names[v]} (${v})`;
    const row = $('#picker-row');
    row.innerHTML = '';
    for (const c of RGB) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `c-${c}` + (color[v] === c ? ' is-cur' : '') + (failed[v] && failed[v].has(c) ? ' is-tried' : '');
      b.setAttribute('aria-label', c + (failed[v] && failed[v].has(c) ? ' (clashed)' : ''));
      b.addEventListener('click', ev => { ev.stopPropagation(); choose(v, c); });
      row.appendChild(b);
    }
    picker.hidden = false;
    const r = stage.getBoundingClientRect();
    let x, y;
    if (e && e.clientX) { x = e.clientX - r.left + 14; y = e.clientY - r.top - 20; }
    else { const b = e.target.getBoundingClientRect(); x = b.left + b.width / 2 - r.left; y = b.top + b.height / 2 - r.top; }
    x = Math.max(8, Math.min(x, r.width - picker.offsetWidth - 8));
    y = Math.max(8, Math.min(y, r.height - picker.offsetHeight - 8));
    picker.style.left = x + 'px';
    picker.style.top = y + 'px';
    row.firstChild.focus({ preventScroll: true });
    draw();
  }
  function closePicker() { if (open === null) return; picker.hidden = true; open = null; draw(); }

  function choose(v, c) {
    if (color[v] !== c) for (const k of Object.keys(failed)) if (k !== v) delete failed[k];
    color[v] = c;
    last = v;
    if (clashes(v, c).length) (failed[v] = failed[v] || new Set()).add(c);
    if (failed[v] && failed[v].size === RGB.length) delete color[v];   // dead end: leave it empty
    picker.hidden = true; open = null;
    draw();
  }

  $('#picker-clear').addEventListener('click', e => {
    e.stopPropagation();
    const v = open;
    delete color[v]; last = v;
    for (const k of Object.keys(failed)) if (k !== v) delete failed[k];
    closePicker();
  });
  picker.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', closePicker);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePicker(); });
  $('#play-graph').addEventListener('change', e => view.setShowGraph(e.target.checked));
  $('#play-reset').addEventListener('click', e => {
    e.stopPropagation();
    for (const k in color) delete color[k];
    failed = {}; last = null; closePicker(); draw();
  });
  draw();
})();

// ------------------------------------------------------------------ chapter 2: 81 maps
(() => {
  const base = { WA: 'red', NT: 'green', Q: 'blue' };
  const owner = { red: 'WA', green: 'NT', blue: 'Q' };
  const view = new MapView($('#prune-map'), AU, { pips: false });
  const tried = new Set();
  view.render({ assignment: base, current: 'SA' });
  $$('.sa-picker button').forEach(b => b.addEventListener('click', () => {
    const c = b.dataset.c;
    tried.add(c);
    b.classList.add('is-tried');
    view.render({ assignment: { ...base, SA: c }, current: 'SA', clash: owner[c] });
    $('#prune-msg').textContent = `SA = ${c} clashes with ${owner[c]}. No way of colouring NSW, V and T can fix that.`;
    if (tried.size === 3) $('#prune-total').classList.add('is-on');
  }));
})();

// ------------------------------------------------------------------ chapter 3: the lab
const lab = (() => {
  const CODE = [
    ['call',     'BACKTRACK(assignment):'],
    ['complete', '  if assignment is complete: return assignment'],
    ['select',   '  var = SELECT-UNASSIGNED-VARIABLE()'],
    ['loop',     '  for each value in ORDER-DOMAIN-VALUES(var):'],
    ['test',     '    if value is consistent with assignment:'],
    ['assign',   '      add var = value'],
    ['fc',       '      forward check: cross value off neighbours'],
    ['recurse',  '      result = BACKTRACK(assignment)'],
    ['ret',      '      if result ≠ failure: return result'],
    ['undo',     '      remove var = value'],
    ['fail',     '  return failure'],
  ];
  const codeEl = $('#lab-code');
  const lines = {};
  for (const [id, text] of CODE) {
    const s = document.createElement('span');
    s.className = 'ln';
    s.textContent = text;
    codeEl.appendChild(s);
    lines[id] = s;
  }

  const state = { graph: 'australia', strategy: 'fixed', ncol: 3, order: [...ORDER_PRESETS.australia[0].order], idx: 0, run: null, playing: false, timer: null };
  const map = new MapView($('#lab-map'), AU);
  const tree = new TreeView($('#lab-tree'));
  const scrub = $('#p-scrub');

  // ---- order editor
  const orderEl = $('#lab-order');
  let dragFrom = null;
  function drawOrder() {
    orderEl.innerHTML = '';
    const usesOrder = STRATEGIES[state.strategy].select === 'fixed';
    orderEl.classList.toggle('is-off', false);
    state.order.forEach((v, i) => {
      const li = document.createElement('li');
      li.draggable = true;
      li.dataset.i = i;
      const name = document.createElement('span');
      name.textContent = v;
      const left = document.createElement('button');
      left.type = 'button'; left.textContent = '‹'; left.setAttribute('aria-label', `Move ${v} earlier`);
      left.disabled = i === 0;
      left.addEventListener('click', () => move(i, i - 1));
      const right = document.createElement('button');
      right.type = 'button'; right.textContent = '›'; right.setAttribute('aria-label', `Move ${v} later`);
      right.disabled = i === state.order.length - 1;
      right.addEventListener('click', () => move(i, i + 1));
      li.append(left, name, right);
      li.addEventListener('dragstart', () => { dragFrom = i; li.classList.add('is-drag'); });
      li.addEventListener('dragend', () => li.classList.remove('is-drag'));
      li.addEventListener('dragover', e => { e.preventDefault(); li.classList.add('is-over'); });
      li.addEventListener('dragleave', () => li.classList.remove('is-over'));
      li.addEventListener('drop', e => { e.preventDefault(); li.classList.remove('is-over'); if (dragFrom !== null) move(dragFrom, i); dragFrom = null; });
      orderEl.appendChild(li);
    });
    const presets = $('#order-presets');
    presets.innerHTML = '';
    for (const p of ORDER_PRESETS[state.graph]) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip-btn'; b.textContent = p.label;
      b.addEventListener('click', () => { state.order = [...p.order]; drawOrder(); rerun(); });
      presets.appendChild(b);
    }
    const hint = document.createElement('span');
    hint.className = 'order-hint';
    hint.textContent = usesOrder ? 'Drag or use the arrows to reorder.' : 'MRV picks the next region itself. The order only breaks exact ties.';
    presets.appendChild(hint);
  }
  function move(from, to) {
    if (to < 0 || to >= state.order.length || from === to) return;
    const [v] = state.order.splice(from, 1);
    state.order.splice(to, 0, v);
    drawOrder(); rerun();
  }

  // ---- run + render
  function rerun({ keepEnd = false } = {}) {
    stop();
    const g = GRAPHS[state.graph];
    const colors = COLOR_NAMES.slice(0, state.ncol);
    state.run = solve({ vars: g.vars, neighbors: g.neighbors, colors, order: state.order, strategy: state.strategy });
    tree.layout(state.run.steps.at(-1).tree);
    scrub.max = state.run.steps.length - 1;
    lines.fc.classList.toggle('is-off', !STRATEGIES[state.strategy].fc);
    state.idx = keepEnd ? state.run.steps.length - 1 : 0;
    render();
  }

  function render() {
    const s = state.run.steps[state.idx];
    map.render(stepView(s));
    $('#c-nodes').textContent = s.counters.nodes;
    $('#c-checks').textContent = s.counters.checks;
    $('#c-back').textContent = s.counters.backtracks;
    const msg = $('#lab-msg');
    msg.textContent = cap(s.msg);
    msg.className = 'narration' + (s.type === 'solution' ? ' is-solution' : s.type === 'fail' && s.depth === undefined && state.idx === state.run.steps.length - 1 && !state.run.found ? ' is-fail' : '');
    let line = { call: 'call', solution: 'complete', select: 'select', try: 'test', conflict: 'test', assign: 'assign', prune: 'fc', undo: 'undo', fail: 'fail' }[s.type];
    for (const [id, el] of Object.entries(lines)) el.classList.toggle('is-on', id === line);
    const cur = tree.render(s.tree, s.node);
    const box = $('#tree-scroll');
    if (cur && box.scrollWidth > box.clientWidth) {
      const ratio = box.scrollWidth / tree.size[0];
      const target = cur[0] * ratio - box.clientWidth / 2;
      box.scrollTo({ left: target, behavior: reduceMotion ? 'auto' : 'smooth' });
    }
    scrub.value = state.idx;
    $('#p-stepno').textContent = `${state.idx + 1} / ${state.run.steps.length}`;
    if (state.run.truncated && state.idx === state.run.steps.length - 1) msg.textContent = 'This run is long, so the replay stops here.';
  }

  const go = i => { state.idx = Math.max(0, Math.min(state.run.steps.length - 1, i)); render(); };
  function play() {
    if (state.idx >= state.run.steps.length - 1) state.idx = 0;
    state.playing = true;
    $('#p-play').classList.add('is-playing');
    $('#p-play').setAttribute('aria-label', 'Pause');
    const tick = () => {
      if (state.idx >= state.run.steps.length - 1) return stop();
      go(state.idx + 1);
      state.timer = setTimeout(tick, +$('#p-speed').value);
    };
    tick();
  }
  function stop() {
    state.playing = false;
    clearTimeout(state.timer);
    $('#p-play').classList.remove('is-playing');
    $('#p-play').setAttribute('aria-label', 'Play');
  }

  $('#p-play').addEventListener('click', () => state.playing ? stop() : play());
  $('#p-next').addEventListener('click', () => { stop(); go(state.idx + 1); });
  $('#p-prev').addEventListener('click', () => { stop(); go(state.idx - 1); });
  $('#p-start').addEventListener('click', () => { stop(); go(0); });
  $('#p-end').addEventListener('click', () => { stop(); go(Infinity); });
  scrub.addEventListener('input', () => { stop(); go(+scrub.value); });
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    const r = $('#lab').getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    if (e.key === 'ArrowRight') { stop(); go(state.idx + 1); }
    else if (e.key === 'ArrowLeft') { stop(); go(state.idx - 1); }
    else if (e.key === 'Home') { stop(); go(0); }
    else if (e.key === 'End') { stop(); go(Infinity); }
    else if (e.key === ' ' && !e.target.closest('button')) { state.playing ? stop() : play(); }
    else return;
    e.preventDefault();
  });

  $('#lab-showgraph').addEventListener('change', e => map.setShowGraph(e.target.checked));
  $('#lab-graph').addEventListener('change', e => setConfig({ graph: e.target.value }));
  $('#lab-strategy').addEventListener('change', e => setConfig({ strategy: e.target.value }));
  $$('#lab-colors input').forEach(r => r.addEventListener('change', () => setConfig({ ncol: +r.value })));

  function setConfig({ graph, strategy, ncol, order }) {
    if (graph && graph !== state.graph) {
      state.graph = graph;
      state.order = [...ORDER_PRESETS[graph][0].order];
      map.setGraph(GRAPHS[graph]);
      map.setShowGraph($('#lab-showgraph').checked);
      $('.lab-graph-toggle').hidden = !GRAPHS[graph].shapes;
      $('#lab-graph').value = graph;
    }
    if (strategy) { state.strategy = strategy; $('#lab-strategy').value = strategy; }
    if (ncol) {
      state.ncol = ncol;
      map.setColors(COLOR_NAMES.slice(0, ncol));
      $$('#lab-colors input').forEach(r => { r.checked = +r.value === ncol; });
    }
    if (order) state.order = [...order];
    drawOrder();
    rerun();
  }

  drawOrder();
  rerun();
  return { setConfig, play };
})();

// buttons elsewhere on the page that load a setup into the lab
$$('[data-load]').forEach(b => b.addEventListener('click', () => {
  const cfg = JSON.parse(b.dataset.load);
  lab.setConfig({ graph: cfg.graph, strategy: cfg.strategy, ncol: cfg.colors, order: cfg.order });
  $('#lab').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
  setTimeout(() => lab.play(), reduceMotion ? 0 : 700);
}));

// ------------------------------------------------------------------ chapter 6: triangle tree with the branches never built
(() => {
  const svg = $('#tri-tree');
  const NS = 'http://www.w3.org/2000/svg';
  const g = GRAPHS.triangle;
  const run = solve({ vars: g.vars, neighbors: g.neighbors, colors: ['blue', 'yellow'], order: ['A', 'B', 'C'], strategy: 'fixed' });
  const built = run.steps.at(-1).tree;
  const key = n => { const path = []; for (let c = n; c && c.parent !== null; c = built[c.parent]) path.unshift(c.val); return path.join('/'); };
  const byPath = new Map(built.map(n => [key(n), n]));
  const W = 520, top = 34, gap = 92, left = 70;
  const mk = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  ['A', 'B', 'C'].forEach((v, d) => { const t = mk('text', { x: 18, y: top + (d + 1) * gap + 5, class: 'tree-level' }); t.textContent = v; });
  const xs = (d, i) => left + ((i + 0.5) * (W - left - 10)) / 2 ** d;
  const nodes = [];
  const walk = (d, i, path) => {
    const x = d === 0 ? (W + left - 10) / 2 : xs(d, i), y = top + d * gap;
    const n = d === 0 ? built[0] : byPath.get(path.join('/'));
    nodes.push({ x, y, n, path, d });
    if (d < 3) ['blue', 'yellow'].forEach((c, k) => walk(d + 1, i * 2 + k, [...path, c]));
  };
  walk(0, 0, []);
  const ge = mk('g', {}), gn = mk('g', {});
  const at = p => nodes.find(o => o.path.join('/') === p.join('/'));
  for (const o of nodes) {
    if (o.d > 0) {
      const p = at(o.path.slice(0, -1));
      mk('line', { x1: p.x, y1: p.y + 12, x2: o.x, y2: o.y - 12, class: 'tedge' + (o.n ? (o.n.status === 'conflict' ? ' is-dead' : '') : ' is-dead'), style: o.n ? '' : 'opacity:.22' }, ge);
    }
    if (!o.n) { mk('circle', { cx: o.x, cy: o.y, r: 11, fill: 'none', stroke: 'currentColor', 'stroke-dasharray': '3 4', 'stroke-width': 1.5, style: 'color:var(--muted)' }, gn); continue; }
    const gg = mk('g', { class: `tnode ${o.d ? 'fill-' + o.n.val : 'is-root'} st-${o.n.status === 'conflict' ? 'conflict' : 'assigned'}`, transform: `translate(${o.x} ${o.y})` }, gn);
    mk('circle', { r: 12 }, gg);
    if (o.n.status === 'conflict') mk('path', { d: 'M-8 -8 L8 8 M8 -8 L-8 8', class: 'tcross' }, gg);
  }
})();

// ------------------------------------------------------------------ chapter 8: results chart
(() => {
  const DATA = [
    { name: 'Baseline', back: 74508, time: 2581, cls: 'is-base' },
    { name: 'MRV', back: 22, time: 52.9 },
    { name: 'MRV + degree', back: 5.7, time: 63.7 },
    { name: 'FC only', back: 3272, time: 127.5 },
    { name: 'Combined', back: 5.7, time: 30.7, cls: 'is-best' },
  ];
  const AX = { back: { lo: 1, hi: 1e5, ticks: [1, 10, 100, '1k', '10k', '100k'], unit: '' }, time: { lo: 10, hi: 1e4, ticks: ['10', '100', '1k', '10k'], unit: ' μs' } };
  const chart = $('#chart');
  const rows = DATA.map(d => {
    const row = document.createElement('div');
    row.className = 'bar-row ' + (d.cls || '');
    row.innerHTML = `<span class="name"></span><span class="bar-track"><span class="bar"></span></span><span class="val"></span>`;
    row.querySelector('.name').textContent = d.name;
    chart.appendChild(row);
    return { d, row };
  });
  const axis = document.createElement('div');
  axis.className = 'chart-axis';
  axis.innerHTML = '<span></span><span class="ticks"></span><span></span>';
  chart.appendChild(axis);
  function draw(metric) {
    const { lo, hi, ticks, unit } = AX[metric];
    const pct = v => (Math.log10(Math.max(v, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) * 100;
    for (const { d, row } of rows) {
      row.querySelector('.bar').style.width = Math.max(pct(d[metric]), 1.5) + '%';
      row.querySelector('.val').textContent = d[metric].toLocaleString('en-US') + unit;
    }
    const t = axis.querySelector('.ticks');
    t.innerHTML = '';
    ticks.forEach((label, i) => {
      const s = document.createElement('span');
      s.style.left = (i / (ticks.length - 1)) * 100 + '%';
      s.textContent = label;
      t.appendChild(s);
    });
    chart.setAttribute('aria-label', `${metric === 'back' ? 'Mean backtracks' : 'Median time'} by solver: ` + DATA.map(d => `${d.name} ${d[metric]}${unit}`).join(', '));
  }
  $$('[data-metric]').forEach(b => b.addEventListener('click', () => {
    $$('[data-metric]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    draw(b.dataset.metric);
  }));
  draw('back');
})();

// ------------------------------------------------------------------ nav highlight + maths
(() => {
  const links = $$('.topbar nav a');
  const targets = links.map(a => $(a.getAttribute('href')));
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) {
      links.forEach(a => a.classList.toggle('is-active', a.getAttribute('href') === '#' + e.target.id));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  targets.forEach(t => t && io.observe(t));
})();

window.addEventListener('load', () => {
  if (window.renderMathInElement) {
    renderMathInElement(document.querySelector('#cost'), { delimiters: [{ left: '$', right: '$', display: false }], throwOnError: false });
  }
});
