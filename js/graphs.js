// Problem instances. Australia is drawn from Natural Earth outlines;
// the other graphs are drawn as nodes and edges.
import { AU_MAP } from './australia-map.js';

const AU_NAMES = {
  WA: 'Western Australia', NT: 'Northern Territory', SA: 'South Australia', Q: 'Queensland',
  NSW: 'New South Wales', V: 'Victoria', T: 'Tasmania',
};

function build({ key, title, vars, edges, shapes, labels, nodes, names, view }) {
  const neighbors = Object.fromEntries(vars.map(v => [v, []]));
  for (const [a, b] of edges) { neighbors[a].push(b); neighbors[b].push(a); }
  return { key, title, vars, edges, neighbors, shapes, labels, nodes, names: names || {}, view };
}

export const GRAPHS = {
  australia: build({
    key: 'australia',
    title: 'Australia',
    vars: ['WA', 'NT', 'SA', 'Q', 'NSW', 'V', 'T'],
    edges: [['WA','NT'],['WA','SA'],['NT','SA'],['NT','Q'],['SA','Q'],['SA','NSW'],['SA','V'],['Q','NSW'],['NSW','V']],
    shapes: AU_MAP.paths,
    labels: AU_MAP.labels,
    names: AU_NAMES,
    view: [10, 20, 760, 690],
  }),
  triangle: build({
    key: 'triangle',
    title: 'Triangle',
    vars: ['A', 'B', 'C'],
    edges: [['A','B'],['B','C'],['A','C']],
    nodes: { A: [420, 150], B: [210, 560], C: [630, 560] },
    view: [0, 0, 840, 700],
  }),
  wheel: build({
    key: 'wheel',
    title: 'Wheel of 6',
    vars: ['H', 'P1', 'P2', 'P3', 'P4', 'P5'],
    edges: [['H','P1'],['H','P2'],['H','P3'],['H','P4'],['H','P5'],['P1','P2'],['P2','P3'],['P3','P4'],['P4','P5'],['P5','P1']],
    nodes: { H: [420, 370], P1: [420, 90], P2: [690, 285], P3: [585, 610], P4: [255, 610], P5: [150, 285] },
    view: [0, 0, 840, 700],
  }),
};

export const ORDER_PRESETS = {
  australia: [
    { label: 'Worked example', order: ['WA', 'NT', 'Q', 'SA', 'NSW', 'V', 'T'] },
    { label: 'Complexity slide', order: ['WA', 'NSW', 'NT', 'Q', 'SA', 'V', 'T'] },
    { label: 'West to east', order: ['WA', 'NT', 'SA', 'Q', 'NSW', 'V', 'T'] },
    { label: 'Tasmania first', order: ['T', 'V', 'WA', 'NSW', 'NT', 'Q', 'SA'] },
  ],
  triangle: [{ label: 'A, B, C', order: ['A', 'B', 'C'] }],
  wheel: [
    { label: 'Hub last', order: ['P1', 'P3', 'P2', 'P4', 'P5', 'H'] },
    { label: 'Hub first', order: ['H', 'P1', 'P2', 'P3', 'P4', 'P5'] },
  ],
};
