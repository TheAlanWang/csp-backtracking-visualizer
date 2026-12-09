// Backtracking search for map colouring, recorded as a list of steps.
//
// Every step is a full snapshot (assignment, domains, counters, tree, code line),
// so the page can jump forwards and backwards without re-running anything.
//
// Counter definitions (same as the slides):
//   search nodes = recursive calls of BACKTRACK
//   value checks = candidate colours tested against the assignment
//   backtracks   = accepted assignments that were later undone

export const STRATEGIES = {
  fixed:    { label: 'Fixed order',   select: 'fixed', fc: false },
  mrv:      { label: 'MRV',           select: 'mrv',   fc: false },
  degree:   { label: 'MRV + degree',  select: 'mrvdeg', fc: false },
  fc:       { label: 'Forward checking', select: 'fixed', fc: true },
  combined: { label: 'MRV + degree + forward checking', select: 'mrvdeg', fc: true },
};

// Pseudocode line ids used by the page to highlight the current line.
export const LINES = {
  call: 'call', complete: 'complete', select: 'select', loop: 'loop',
  test: 'test', assign: 'assign', fc: 'fc', recurse: 'recurse',
  undo: 'undo', fail: 'fail', success: 'success',
};

export function solve({ vars, neighbors, colors, order, strategy, maxSteps = 4000 }) {
  const cfg = STRATEGIES[strategy];
  const assignment = {};
  const domains = Object.fromEntries(vars.map(v => [v, [...colors]]));
  const counters = { nodes: 0, checks: 0, backtracks: 0 };
  const tree = [{ id: 0, parent: null, depth: 0, var: null, val: null, status: 'root' }];
  const steps = [];
  let truncated = false;

  const snap = (type, line, data) => {
    if (steps.length >= maxSteps) { truncated = true; throw STOP; }
    steps.push({
      type, line, ...data,
      assignment: { ...assignment },
      domains: Object.fromEntries(vars.map(v => [v, [...domains[v]]])),
      counters: { ...counters },
      tree: tree.map(n => ({ ...n })),
    });
  };

  // ---- variable selection ---------------------------------------------------
  const legalCount = v =>
    cfg.fc ? domains[v].length
           : colors.filter(c => !neighbors[v].some(n => assignment[n] === c)).length;
  const freeDegree = v => neighbors[v].filter(n => !(n in assignment)).length;

  function selectVar() {
    const unassigned = order.filter(v => !(v in assignment));
    if (cfg.select === 'fixed') return { v: unassigned[0], why: 'next in the fixed order' };
    let best = unassigned[0];
    for (const v of unassigned) {
      const a = [legalCount(v), cfg.select === 'mrvdeg' ? -freeDegree(v) : 0];
      const b = [legalCount(best), cfg.select === 'mrvdeg' ? -freeDegree(best) : 0];
      if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) best = v;
    }
    const left = legalCount(best);
    const why = cfg.select === 'mrvdeg'
      ? `fewest colours left (${left}), ties broken by most uncoloured neighbours (${freeDegree(best)})`
      : `fewest colours left (${left})`;
    return { v: best, why };
  }

  // ---- the search -------------------------------------------------------------
  function backtrack(parentId, depth) {
    counters.nodes++;
    snap('call', LINES.call, { node: parentId, depth,
      msg: depth === 0 ? 'Start with an empty assignment.' : `Recurse: ${Object.keys(assignment).length} of ${vars.length} regions coloured.` });

    if (Object.keys(assignment).length === vars.length) {
      snap('solution', LINES.success, { node: parentId,
        msg: 'Every region has a colour and every border has two different colours. Done.' });
      return true;
    }

    const { v, why } = selectVar();
    snap('select', LINES.select, { node: parentId, var: v, msg: `Pick ${v}: ${why}.` });

    const values = cfg.fc ? [...domains[v]] : [...colors];
    for (const c of values) {
      counters.checks++;
      const id = tree.length;
      tree.push({ id, parent: parentId, depth: depth + 1, var: v, val: c, status: 'trying' });
      snap('try', LINES.test, { node: id, var: v, val: c, msg: `Try ${c} for ${v}.` });

      const clash = neighbors[v].find(n => assignment[n] === c);
      if (clash) {
        tree[id].status = 'conflict';
        snap('conflict', LINES.test, { node: id, var: v, val: c, with: clash,
          msg: `${c} clashes with ${clash}. Skip it, and skip everything below it.` });
        continue;
      }

      assignment[v] = c;
      tree[id].status = 'assigned';
      snap('assign', LINES.assign, { node: id, var: v, val: c, msg: `${c} is consistent. Colour ${v} ${c}.` });

      let pruned = [];
      let wiped = null;
      if (cfg.fc) {
        for (const n of neighbors[v]) {
          if (!(n in assignment) && domains[n].includes(c)) {
            domains[n] = domains[n].filter(x => x !== c);
            pruned.push(n);
            if (domains[n].length === 0) { wiped = n; break; }
          }
        }
        snap('prune', LINES.fc, { node: id, var: v, val: c, pruned, wiped,
          msg: pruned.length
            ? `Forward check: cross ${c} off ${pruned.join(', ')}.` + (wiped ? ` ${wiped} has no colours left.` : '')
            : 'Forward check: no neighbour loses a colour.' });
      }

      if (!wiped) {
        if (backtrack(id, depth + 1)) return true;
      } else {
        tree[id].status = 'wipeout';
      }

      for (const n of pruned) domains[n] = colors.filter(x => domains[n].includes(x) || x === c);
      delete assignment[v];
      counters.backtracks++;
      if (tree[id].status !== 'wipeout') tree[id].status = 'undone';
      snap('undo', LINES.undo, { node: id, var: v, val: c,
        msg: wiped
          ? `Dead end found early. Undo ${v} = ${c} and put the crossed-out colours back.`
          : `Nothing below works. Undo ${v} = ${c}.` });
    }

    snap('fail', LINES.fail, { node: parentId, var: v,
      msg: depth === 0 ? 'Every branch failed: no colouring exists.' : `${v} has no colour left. Return failure to the caller.` });
    return false;
  }

  let found = false;
  try { found = backtrack(0, 0); } catch (e) { if (e !== STOP) throw e; }
  return { steps, found, truncated, counters: { ...counters } };
}

const STOP = Symbol('stop');
