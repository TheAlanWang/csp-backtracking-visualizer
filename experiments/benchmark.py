"""Reproducible graph-colouring benchmark for backtracking search.

Five solver versions share one recursive backtracking framework and the same
instrumentation:

    basic      fixed variable order, no forward checking (the baseline)
    mrv        minimum remaining values
    mrvdegree  MRV with the degree heuristic as tie-breaker
    fc         fixed variable order with forward checking
    combined   MRV + degree + forward checking

Two workloads (identified by their legacy group IDs, which also feed the seeds):

    3    the Australia map (7 nodes, 9 edges), one graph in 90 variable orders
    4.5  30 seeded planted-3-colourable random graphs (40 nodes, 90 edges),
         3 variable orders each

Usage:
    python3 benchmark.py > results/raw_results.json
    python3 benchmark.py --skip-timing > results/raw_results.json
"""
import argparse
import json
import platform
import statistics
import sys
from time import perf_counter_ns

STRATEGIES = ('basic', 'mrv', 'mrvdegree', 'fc', 'combined')
COLORS = (0, 1, 2)
LIMIT = 250_000  # search-node limit (recursive calls of backtrack)
GROUPS = (3, 4.5)  # legacy group IDs; Australia's actual mean degree is 18/7
AUSTRALIA = ('WA', 'NT', 'SA', 'Q', 'NSW', 'V', 'T')


# ---------------------------------------------------------------- inputs

def rng(seed):
    """Deterministic 32-bit linear congruential random generator."""
    def next_value():
        nonlocal seed
        seed = (1664525 * seed + 1013904223) & 0xffffffff
        return seed / 4294967296
    return next_value


def shuffle(values, random_value):
    """In-place Fisher-Yates shuffle driven by `random_value`."""
    for i in range(len(values) - 1, 0, -1):
        j = int(random_value() * (i + 1))
        values[i], values[j] = values[j], values[i]
    return values


def graph(group, index):
    """Return one test graph with a planted colouring that proves it solvable.

    The planted colouring is used only to build and check the input; it is
    never given to the solver.
    """
    if group == 3:
        # Australia; vertex i is AUSTRALIA[i]. T (6) has no neighbours.
        n, seed = 7, 20261205
        edges = [(0, 1), (0, 2), (1, 2), (1, 3), (2, 3), (2, 4), (2, 5), (3, 4), (4, 5)]
        planted = [0, 1, 2, 0, 1, 0, 0]
    else:
        # Seeds 20265705 ... 20265734 for index 0 ... 29.
        n, seed = 40, 20261205 + round(group * 1000) + index
        r = rng(seed)
        planted = shuffle([i % 3 for i in range(n)], r)
        pool = [(u, v) for u in range(n) for v in range(u + 1, n)
                if planted[u] != planted[v]]
        edges = shuffle(pool, r)[:90]
    neighbors = {v: [] for v in range(n)}
    for u, v in edges:
        neighbors[u].append(v)
        neighbors[v].append(u)
    return dict(seed=seed, edges=edges, neighbors=neighbors, planted=planted)


def order_for(g, index):
    """Deterministic initial variable order for one test input."""
    return shuffle(list(g['neighbors']), rng(g['seed'] + 100000 + index * 7919))


# ---------------------------------------------------------------- solver

def solve(g, order, strategy):
    """Five versions share one recursive solver and common instrumentation.

    Counters:
      nodes       recursive calls of backtrack
      backtracks  accepted assignments later undone because the branch failed
                  (including a forward-checking wipe-out), but not the
                  unwinding after the node limit is hit
      checks      colour comparisons against assigned neighbours, legal-colour
                  checks during MRV selection, and neighbour-domain checks in
                  forward checking
    """
    neighbors = g['neighbors']
    n = len(neighbors)
    assignment = {}
    domains = {v: list(COLORS) for v in neighbors}
    use_fc = strategy in ('fc', 'combined')
    use_degree = strategy in ('mrvdegree', 'combined')
    nodes = backtracks = checks = 0
    limited = False

    def conflict(var, color):
        nonlocal checks
        for v in neighbors[var]:
            if v in assignment:
                checks += 1
                if assignment[v] == color:
                    return True
        return False

    def select_variable():
        # Baseline and FC-only use the group's fixed-order selection.
        if strategy in ('basic', 'fc'):
            return order[len(assignment)], None
        # MRV, ties broken by degree (when enabled), then by the initial order.
        best_var, best_key = None, None
        for v in order:
            if v in assignment:
                continue
            # Without FC, recompute legal colours for MRV.
            remaining = (len(domains[v]) if use_fc else
                         sum(not conflict(v, c) for c in COLORS))
            degree = (sum(w not in assignment for w in neighbors[v])
                      if use_degree else 0)
            key = (remaining, -degree)
            if best_key is None or key < best_key:
                best_var, best_key = v, key
        return best_var, best_key[0]

    def forward_check(var, color):
        nonlocal checks
        changed = []
        for v in neighbors[var]:
            if v not in assignment:
                checks += 1
                if color in domains[v]:
                    domains[v].remove(color)
                    changed.append(v)
                    if not domains[v]:
                        return False, changed
        return True, changed

    def backtrack():
        nonlocal nodes, backtracks, limited
        if nodes >= LIMIT:
            limited = True
            return False
        nodes += 1
        if len(assignment) == n:
            return True
        var, remaining = select_variable()
        if not use_fc and remaining == 0:
            return False
        for color in (list(domains[var]) if use_fc else COLORS):
            if not use_fc and conflict(var, color):
                continue
            assignment[var] = color
            ok, changed = forward_check(var, color) if use_fc else (True, [])
            if ok and backtrack():
                return True
            if limited:
                return False  # do not count budget-abort unwinding as backtracks
            for v in changed:
                domains[v].append(color)
                domains[v].sort()  # preserve fixed colour order
            del assignment[var]
            backtracks += 1
        return False

    solved = backtrack()
    return dict(status='solved' if solved else 'limit' if limited else 'unsolvable',
                backtracks=backtracks, checks=checks, nodes=nodes,
                solution=[assignment[v] for v in range(n)] if solved else None)


def verify(g, result):
    """True if the returned colouring is complete, uses COLORS and respects every
    edge; None if the solver returned no colouring."""
    if result['status'] != 'solved':
        return None
    c = result['solution']
    return (len(c) == len(g['neighbors'])
            and all(type(v) is int and v in COLORS for v in c)
            and all(c[u] != c[v] for u, v in g['edges']))


def matched(t):
    """An input is shared when all five versions returned a valid solution."""
    return all(t['results'][s]['valid'] is True for s in STRATEGIES)


# ---------------------------------------------------------------- timing

def time_trial(g, t):
    """Warm-up and three rotated timing batches, each at least 1 ms.

    Stores the median of the per-batch mean times, in microseconds. Only
    shared inputs are timed; graph generation and verification are outside
    the timed region.
    """
    if not matched(t):
        return
    order = t['order']
    timings = {s: [] for s in STRATEGIES}
    for s in STRATEGIES:
        solve(g, order, s)
    for b in range(3):
        for q in range(len(STRATEGIES)):
            s = STRATEGIES[(q + b + t['index'] + t['orderIndex']) % len(STRATEGIES)]
            count, start = 0, perf_counter_ns()
            while True:
                solve(g, order, s)
                count += 1
                elapsed = perf_counter_ns() - start
                if elapsed >= 1_000_000:
                    break
            timings[s].append(elapsed / 1000 / count)
    for s in STRATEGIES:
        t['results'][s]['us'] = statistics.median(timings[s])


# ---------------------------------------------------------------- experiment

def run(skip_timing=False):
    trials = []
    for group in GROUPS:
        for i in range(30):
            g = graph(group, i)
            assert all(g['planted'][u] != g['planted'][v] for u, v in g['edges'])
            for j in range(3):
                order = order_for(g, i * 3 + j if group == 3 else j)
                results = {}
                for s in STRATEGIES:
                    r = solve(g, order, s)
                    r['valid'], r['us'] = verify(g, r), None
                    results[s] = r
                t = dict(degree=group, index=i, seed=g['seed'], orderIndex=j,
                         order=order, results=results)
                if not skip_timing:
                    time_trial(g, t)
                trials.append(t)
        print(f'Completed workload {group}', file=sys.stderr)
    summary = []
    for group in GROUPS:
        inputs = [t for t in trials if t['degree'] == group]
        shared = [t for t in inputs if matched(t)]
        stats = []
        for s in STRATEGIES:
            rows = [t['results'][s] for t in shared]
            times = [r['us'] for r in rows if r['us'] is not None]
            stats.append(dict(
                s=s,
                solved=sum(t['results'][s]['valid'] is True for t in inputs),
                mean=statistics.mean(r['backtracks'] for r in rows),
                median=statistics.median(r['backtracks'] for r in rows),
                us=statistics.median(times) if times else None,
                checks=statistics.median(r['checks'] for r in rows)))
        summary.append(dict(d=group, matched=len(shared), stats=stats))
    return dict(runtime={'language': 'Python', 'version': platform.python_version(),
                         'platform': platform.platform(), 'timing_enabled': not skip_timing},
                summary=summary, trials=trials)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--skip-timing', action='store_true',
                        help='Only reproduce deterministic metrics')
    args = parser.parse_args()
    print(json.dumps(run(args.skip_timing), separators=(',', ':')))
