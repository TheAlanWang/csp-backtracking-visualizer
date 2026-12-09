// SVG views: the map (or constraint graph) and the search tree.

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};

export const COLOR_NAMES = ['red', 'green', 'blue', 'yellow'];

// ---------------------------------------------------------------------------
// Map view
// ---------------------------------------------------------------------------
export class MapView {
  constructor(svg, graph, { colors = COLOR_NAMES.slice(0, 3), pips = true, showGraph = false, onPick } = {}) {
    this.svg = svg;
    this.colors = colors;
    this.pips = pips;
    this.onPick = onPick;
    this.setGraph(graph);
    this.setShowGraph(showGraph);
  }

  setGraph(graph) {
    this.graph = graph;
    const svg = this.svg;
    svg.innerHTML = '';
    svg.setAttribute('viewBox', graph.view.join(' '));
    svg.classList.toggle('is-graph', !graph.shapes);
    this.regions = {};
    this.labels = {};
    this.pipGroups = {};
    this.edgeEls = [];

    const pos = v => graph.shapes ? graph.labels[v] : graph.nodes[v];
    this.pos = pos;

    const gShapes = el('g', { class: 'regions' }, svg);
    const gEdges = el('g', { class: 'constraint-edges' }, svg);
    const gLabels = el('g', { class: 'labels' }, svg);

    for (const [a, b] of graph.edges) {
      const [x1, y1] = pos(a), [x2, y2] = pos(b);
      const line = el('line', { x1, y1, x2, y2, class: 'cedge' }, gEdges);
      line.dataset.a = a; line.dataset.b = b;
      this.edgeEls.push(line);
    }

    for (const v of graph.vars) {
      let shape;
      if (graph.shapes) {
        shape = el('path', { d: graph.shapes[v], class: 'region' }, gShapes);
      } else {
        const [x, y] = graph.nodes[v];
        shape = el('circle', { cx: x, cy: y, r: 74, class: 'region' }, gLabels);
      }
      shape.dataset.v = v;
      const title = el('title', {}, shape);
      title.textContent = graph.names[v] || v;
      if (this.onPick) {
        shape.setAttribute('tabindex', '0');
        shape.setAttribute('role', 'button');
        shape.setAttribute('aria-label', `${graph.names[v] || v}: change colour`);
        shape.addEventListener('click', e => { e.stopPropagation(); this.onPick(v, e); });
        shape.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); this.onPick(v, e); } });
      }
      this.regions[v] = shape;

      const [x, y] = pos(v);
      const g = el('g', { class: 'label', transform: `translate(${x} ${y})` }, gLabels);
      const t = el('text', { class: 'label-text', 'text-anchor': 'middle', y: graph.shapes ? 9 : 12 }, g);
      t.textContent = v;
      this.labels[v] = g;
      const pg = el('g', { class: 'pips', transform: `translate(0 ${graph.shapes ? 26 : 40})` }, g);
      this.pipGroups[v] = pg;
    }
  }

  setColors(colors) { this.colors = colors; }
  setShowGraph(on) { this.svg.classList.toggle('show-graph', !!on); }

  // state: { assignment, domains?, current?, clash?, wiped?, pruned? }
  render({ assignment = {}, domains = null, current = null, clash = null, wiped = null, pruned = [], conflicts = [], tentative = null, dead = null, selected = null } = {}) {
    const g = this.graph;
    for (const v of g.vars) {
      const r = this.regions[v];
      const tent = tentative && tentative.var === v && !assignment[v];
      const c = assignment[v] || (tent ? tentative.val : null);
      r.setAttribute('class', 'region' + (c ? ` fill-${c}` : '') + (v === current ? ' is-current' : '')
        + (v === clash ? ' is-clash' : '') + (v === wiped ? ' is-wiped' : '') + (pruned.includes(v) ? ' is-pruned' : '')
        + (conflicts.includes(v) ? ' is-clash' : '') + (tent ? ' is-tentative' : '') + (v === dead ? ' is-dead' : '') + (v === selected ? ' is-current' : ''));
      this.labels[v].setAttribute('class', 'label' + (c && !tent ? ' on-fill' : ''));

      const pg = this.pipGroups[v];
      pg.innerHTML = '';
      if (this.pips && !assignment[v]) {
        const left = domains ? domains[v] : this.colors;
        const n = this.colors.length, gap = 15;
        this.colors.forEach((col, i) => {
          const on = left.includes(col);
          el('circle', { cx: (i - (n - 1) / 2) * gap, cy: 0, r: 5.5, class: `pip pip-${col}` + (on ? '' : ' is-out') }, pg);
        });
      }
    }
    for (const line of this.edgeEls) {
      const { a, b } = line.dataset;
      const hot = (current && clash && ((a === current && b === clash) || (b === current && a === clash)))
        || (conflicts.includes(a) && conflicts.includes(b) && assignment[a] && assignment[a] === assignment[b]);
      line.setAttribute('class', 'cedge' + (hot ? ' is-hot' : ''));
    }
  }
}

// ---------------------------------------------------------------------------
// Search tree view
// ---------------------------------------------------------------------------
export class TreeView {
  constructor(svg) { this.svg = svg; }

  // Lay out the final tree once, so nodes never move while the search plays.
  layout(finalTree) {
    const kids = finalTree.map(() => []);
    for (const n of finalTree) if (n.parent !== null) kids[n.parent].push(n.id);
    const x = new Array(finalTree.length);
    let leaf = 0;
    const walk = id => {
      if (!kids[id].length) { x[id] = leaf++; return; }
      kids[id].forEach(walk);
      x[id] = (x[kids[id][0]] + x[kids[id][kids[id].length - 1]]) / 2;
    };
    walk(0);
    const depth = Math.max(...finalTree.map(n => n.depth));
    const W = Math.max(leaf, 1), sx = 46, sy = 74, pad = 34;
    this.pos = finalTree.map(n => [pad + x[n.id] * sx, pad + n.depth * sy]);
    this.size = [pad * 2 + (W - 1) * sx, pad * 2 + depth * sy];
    this.levelVars = [];
    for (const n of finalTree) if (n.var && !this.levelVars[n.depth]) this.levelVars[n.depth] = n.var;
    this.fixedLevels = finalTree.every(n => !n.var || this.levelVars[n.depth] === n.var);
  }

  render(tree, currentId) {
    const svg = this.svg;
    const [w, h] = this.size;
    const gutter = this.fixedLevels ? 44 : 0;
    svg.setAttribute('viewBox', `${-gutter} 0 ${w + gutter} ${h}`);
    svg.style.minWidth = Math.min(w + gutter, 2400) * 0.62 + 'px';
    svg.innerHTML = '';
    const gl = el('g', { class: 'tree-levels' }, svg);
    if (this.fixedLevels) {
      this.levelVars.forEach((v, d) => {
        if (!v) return;
        const t = el('text', { x: -gutter + 6, y: this.pos[0][1] + d * 74 + 5, class: 'tree-level' }, gl);
        t.textContent = v;
      });
    }
    const ge = el('g', {}, svg), gn = el('g', {}, svg);
    const r = 13;
    for (const n of tree) {
      const [x, y] = this.pos[n.id];
      if (n.parent !== null) {
        const [px, py] = this.pos[n.parent];
        const dead = n.status === 'undone' || n.status === 'conflict' || n.status === 'wipeout';
        el('line', { x1: px, y1: py + r, x2: x, y2: y - r, class: 'tedge' + (dead ? ' is-dead' : '') }, ge);
      }
      const cls = ['tnode', `st-${n.status}`, n.val ? `fill-${n.val}` : 'is-root'];
      if (n.id === currentId) cls.push('is-current');
      const g = el('g', { class: cls.join(' '), transform: `translate(${x} ${y})` }, gn);
      el('circle', { r }, g);
      if (n.status === 'conflict' || n.status === 'wipeout') {
        el('path', { d: 'M-8 -8 L8 8 M8 -8 L-8 8', class: 'tcross' }, g);
      }
      const t = el('title', {}, g);
      t.textContent = n.var ? `${n.var} = ${n.val} (${n.status})` : 'start';
    }
    const cur = this.pos[currentId];
    return cur;
  }
}
