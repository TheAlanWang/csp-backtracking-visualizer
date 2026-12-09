"""Summary statistics from the benchmark output.

    python3 summarize_results.py                 # reads results/raw_results.json
    python3 summarize_results.py other.json

Writes results/summary.csv (one row per workload and solver version) and prints
the result tables in Markdown, as used in README.md. Every number is computed
from the per-input trials, so the tables always match the raw results.
Standard library only.
"""
import argparse
import csv
import json
import os
import statistics
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
RESULTS = os.path.join(HERE, 'results')

STRATEGIES = ('basic', 'mrv', 'mrvdegree', 'fc', 'combined')
LABELS = {
    'basic': 'Baseline',
    'mrv': 'MRV',
    'mrvdegree': 'MRV + degree',
    'fc': 'FC only',
    'combined': 'Combined',
}
WORKLOADS = {3: 'australia', 4.5: 'complex'}
TITLES = {'australia': 'Simple case: Australia map', 'complex': 'Complex case: 40-node random graphs'}


def summarize(raw):
    """Per-workload statistics, recomputed from the trials."""
    out = {}
    for group, name in WORKLOADS.items():
        inputs = [t for t in raw['trials'] if t['degree'] == group]
        shared = [t for t in inputs if all(t['results'][s]['valid'] is True for s in STRATEGIES)]
        rows = {}
        for s in STRATEGIES:
            runs = [t['results'][s] for t in shared]
            times = [r['us'] for r in runs if r['us'] is not None]
            rows[s] = dict(
                solved=sum(t['results'][s]['valid'] is True for t in inputs),
                limit=sum(t['results'][s]['status'] == 'limit' for t in inputs),
                mean_backtracks=statistics.mean(r['backtracks'] for r in runs),
                median_backtracks=statistics.median(r['backtracks'] for r in runs),
                median_checks=statistics.median(r['checks'] for r in runs),
                median_us=statistics.median(times) if len(times) == len(runs) else None,
            )
        base = rows['basic']
        for r in rows.values():
            r['completion'] = 100 * r['solved'] / len(inputs)
            r['reduction'] = (100 * (1 - r['mean_backtracks'] / base['mean_backtracks'])
                              if base['mean_backtracks'] else None)
        timed = [s for s in STRATEGIES if rows[s]['median_us'] is not None]
        for s in STRATEGIES:
            rows[s]['time_rank'] = (sorted(timed, key=lambda k: rows[k]['median_us']).index(s) + 1
                                    if len(timed) == len(STRATEGIES) else None)
        out[name] = dict(inputs=len(inputs), shared=len(shared), rows=rows)
    return out


def verification(raw):
    counts = Counter()
    limit_by = Counter()
    for t in raw['trials']:
        for s, r in t['results'].items():
            if r['valid'] is True:
                counts['valid'] += 1
            elif r['valid'] is False:
                counts['invalid'] += 1
            else:
                counts[r['status']] += 1
            if r['status'] == 'limit':
                limit_by[f"{WORKLOADS[t['degree']]} / {LABELS[s]}"] += 1
    return dict(total=sum(counts.values()), valid=counts['valid'], limit=counts['limit'],
                invalid=counts['invalid'], unsolvable=counts['unsolvable'],
                limit_by=dict(limit_by))


def write_csv(stats, path):
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['workload', 'strategy', 'label', 'inputs', 'shared_solved_inputs',
                    'solved', 'search_limit_reached', 'completion_rate_pct',
                    'mean_backtracks', 'median_backtracks', 'mean_backtrack_reduction_pct',
                    'median_constraint_checks', 'runtime_rank'])
        for name, block in stats.items():
            for s, r in block['rows'].items():
                w.writerow([name, s, LABELS[s], block['inputs'], block['shared'],
                            r['solved'], r['limit'], f"{r['completion']:.1f}",
                            f"{r['mean_backtracks']:.4f}", r['median_backtracks'],
                            '' if r['reduction'] is None else f"{r['reduction']:.4f}",
                            r['median_checks'],
                            '' if r['time_rank'] is None else r['time_rank']])


def fmt(v):
    return f'{int(v):,}' if v == int(v) else f'{v:,.2f}'


def markdown(raw, stats, checks):
    rt = raw['runtime']
    lines = [f"Python {rt['version']} on {rt['platform']}, timing "
             f"{'enabled' if rt['timing_enabled'] else 'disabled'}. "
             "Runtime rank: 1 = lowest median time within the workload.", '']
    for name, block in stats.items():
        lines += [f"### {TITLES[name]}", '',
                  f"{block['shared']} of {block['inputs']} inputs solved by all five versions.", '',
                  '| Version | Mean backtracks | Median constraint checks | Runtime rank '
                  '| Solved | Completion rate |',
                  '| --- | ---: | ---: | ---: | ---: | ---: |']
        for s, r in block['rows'].items():
            rank = 'not measured' if r['time_rank'] is None else r['time_rank']
            lines.append(f"| {LABELS[s]} | {fmt(r['mean_backtracks'])} | {fmt(r['median_checks'])} "
                         f"| {rank} | {r['solved']}/{block['inputs']} "
                         f"| {r['completion']:.1f}% |")
        lines.append('')
    lines += ['### Mean backtrack reduction relative to Baseline', '',
              '| Version | Australia | Complex |', '| --- | ---: | ---: |']
    for s in STRATEGIES[1:]:
        lines.append(f"| {LABELS[s]} | {stats['australia']['rows'][s]['reduction']:.2f}% "
                     f"| {stats['complex']['rows'][s]['reduction']:.2f}% |")
    lines += ['', '### Correctness verification', '',
              '| Metric | Result |', '| --- | ---: |',
              f"| Total solver configurations | {checks['total']} |",
              f"| Valid solutions | {checks['valid']} |",
              f"| Search limit reached | {checks['limit']} |",
              f"| Invalid solutions | {checks['invalid']} |",
              f"| Unsolvable | {checks['unsolvable']} |", '',
              'Search-limit stops by workload and version: '
              + ', '.join(f'{k}: {v}' for k, v in checks['limit_by'].items()) + '.']
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('results', nargs='?', default=os.path.join(RESULTS, 'raw_results.json'))
    args = parser.parse_args()
    with open(args.results) as f:
        raw = json.load(f)
    stats = summarize(raw)
    os.makedirs(RESULTS, exist_ok=True)
    write_csv(stats, os.path.join(RESULTS, 'summary.csv'))
    print(markdown(raw, stats, verification(raw)))


if __name__ == '__main__':
    main()
