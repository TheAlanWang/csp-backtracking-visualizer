"""Turn benchmark output into summary statistics, figures and website data.

    python3 plot_results.py                  # reads results/raw_results.json
    python3 plot_results.py --no-charts      # CSV, SVG graphs and site data only

Writes
    results/summary.csv            one row per workload and solver version
    figures/australia_graph.svg    Australia constraint graph with a found colouring
    figures/complex_graph.svg      one of the 30 random test graphs with a found colouring
    figures/*_comparison.png       bar charts (needs matplotlib)
    figures/completion_rate.png
    ../js/results-data.js          numbers shown in chapter 8 of the website

Graph generation and the solver are imported from benchmark.py, so the drawn
graphs are the exact experimental inputs. Only the standard library is needed
except for the PNG charts.
"""
import argparse
import csv
import json
import math
import os
from collections import Counter

import benchmark as bm

HERE = os.path.dirname(os.path.abspath(__file__))
RESULTS = os.path.join(HERE, 'results')
FIGURES = os.path.join(HERE, 'figures')
SITE_DATA = os.path.join(HERE, '..', 'js', 'results-data.js')

LABELS = {
    'basic': 'Baseline',
    'mrv': 'MRV',
    'mrvdegree': 'MRV + degree',
    'fc': 'FC only',
    'combined': 'Combined',
}
# One colour per version, used in every chart (matches --s-* in styles.css).
STRATEGY_COLORS = {
    'basic': '#6b7780',
    'mrv': '#e2a438',
    'mrvdegree': '#c2662d',
    'fc': '#2f8f62',
    'combined': '#336ad1',
}
WORKLOADS = {3: 'australia', 4.5: 'complex'}
WORKLOAD_TITLES = {'australia': 'Australia map (7 nodes, 9 edges)',
                   'complex': '40-node random graphs (90 edges)'}
MAP_COLORS = ('#d6453d', '#2f8f62', '#336ad1')  # colour 0, 1, 2 = red, green, blue
STAT_NOTE = ('Backtracks and runtime are compared on shared solved inputs; '
             'completion rates use all 90 inputs.')


# ---------------------------------------------------------------- statistics

def summarize(raw):
    """Per-workload statistics; every number is recomputed from the trials."""
    out = {}
    for block in raw['summary']:
        key = WORKLOADS[block['d']]
        trials = [t for t in raw['trials'] if t['degree'] == block['d']]
        base = next(s for s in block['stats'] if s['s'] == 'basic')
        rows = []
        for s in block['stats']:
            limit = sum(t['results'][s['s']]['status'] == 'limit' for t in trials)
            rows.append(dict(
                key=s['s'],
                label=LABELS[s['s']],
                solved=s['solved'],
                total=len(trials),
                limit=limit,
                completion=100 * s['solved'] / len(trials),
                mean_backtracks=s['mean'],
                median_backtracks=s['median'],
                reduction=(100 * (1 - s['mean'] / base['mean']) if base['mean'] else None),
                median_checks=s['checks'],
                median_us=s['us'],
                speedup=(base['us'] / s['us'] if s['us'] and base['us'] else None),
            ))
        out[key] = dict(shared=block['matched'], inputs=len(trials), rows=rows)
    return out


def verification(raw):
    statuses = Counter()
    for t in raw['trials']:
        for s, r in t['results'].items():
            if r['valid'] is True:
                statuses['valid'] += 1
            elif r['valid'] is False:
                statuses['invalid'] += 1
            else:
                statuses[r['status']] += 1
    limit_by = Counter((WORKLOADS[t['degree']], s) for t in raw['trials']
                       for s, r in t['results'].items() if r['status'] == 'limit')
    return dict(total=sum(statuses.values()), valid=statuses['valid'],
                limit=statuses['limit'], invalid=statuses['invalid'],
                unsolvable=statuses['unsolvable'],
                limit_by={f'{w}/{s}': n for (w, s), n in limit_by.items()})


def write_csv(stats, path):
    fields = ['workload', 'strategy', 'label', 'inputs', 'shared_solved_inputs',
              'solved', 'search_limit_reached', 'completion_rate_pct',
              'mean_backtracks', 'median_backtracks', 'mean_backtrack_reduction_pct',
              'median_constraint_checks', 'median_time_us', 'speedup_vs_baseline']
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(fields)
        for name, block in stats.items():
            for r in block['rows']:
                w.writerow([name, r['key'], r['label'], block['inputs'], block['shared'],
                            r['solved'], r['limit'], f"{r['completion']:.1f}",
                            f"{r['mean_backtracks']:.4f}", r['median_backtracks'],
                            '' if r['reduction'] is None else f"{r['reduction']:.4f}",
                            r['median_checks'],
                            '' if r['median_us'] is None else f"{r['median_us']:.3f}",
                            '' if r['speedup'] is None else f"{r['speedup']:.3f}"])


def write_site_data(raw, stats, checks, path):
    data = dict(
        runtime=raw['runtime'],
        note=STAT_NOTE,
        strategies=[dict(key=k, label=v) for k, v in LABELS.items()],
        workloads=stats,
        verification=checks,
    )
    with open(path, 'w') as f:
        f.write('// Generated by experiments/plot_results.py from experiments/results/raw_results.json.\n')
        f.write('// Do not edit by hand: rerun the benchmark and this script instead.\n')
        f.write('export const RESULTS = ')
        f.write(json.dumps(data, indent=2))
        f.write(';\n')


# ---------------------------------------------------------------- graph drawings

def found_colouring(g, order):
    """Colouring returned by the Combined solver for this input (verified)."""
    r = bm.solve(g, order, 'combined')
    assert bm.verify(g, r) is True
    return r['solution']


def spring_layout(n, edges, iterations=400, seed=1):
    """Deterministic Fruchterman-Reingold layout in the unit square."""
    r = bm.rng(seed)
    pos = [[r(), r()] for _ in range(n)]
    k = math.sqrt(1 / n)
    temp = 0.1
    for _ in range(iterations):
        disp = [[0.0, 0.0] for _ in range(n)]
        for i in range(n):
            for j in range(i + 1, n):
                dx, dy = pos[i][0] - pos[j][0], pos[i][1] - pos[j][1]
                d = max(math.hypot(dx, dy), 1e-4)
                f = k * k / d
                disp[i][0] += dx / d * f; disp[i][1] += dy / d * f
                disp[j][0] -= dx / d * f; disp[j][1] -= dy / d * f
        for u, v in edges:
            dx, dy = pos[u][0] - pos[v][0], pos[u][1] - pos[v][1]
            d = max(math.hypot(dx, dy), 1e-4)
            f = d * d / k
            disp[u][0] -= dx / d * f; disp[u][1] -= dy / d * f
            disp[v][0] += dx / d * f; disp[v][1] += dy / d * f
        for i in range(n):
            d = max(math.hypot(*disp[i]), 1e-4)
            step = min(d, temp)
            pos[i][0] += disp[i][0] / d * step
            pos[i][1] += disp[i][1] / d * step
        temp = max(temp * 0.99, 0.002)
    xs, ys = [p[0] for p in pos], [p[1] for p in pos]
    return [((x - min(xs)) / (max(xs) - min(xs)), (y - min(ys)) / (max(ys) - min(ys)))
            for x, y in pos]


def graph_svg(points, edges, colours, labels, radius, title, size=(640, 520)):
    w, h = size
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" '
           f'role="img" aria-label="{title}">',
           f'<title>{title}</title>',
           '<g stroke="#8d9aa2" stroke-width="2" stroke-linecap="round">']
    for u, v in edges:
        (x1, y1), (x2, y2) = points[u], points[v]
        out.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}"/>')
    out.append('</g>')
    font = 'font-family="system-ui, sans-serif" font-weight="700" text-anchor="middle"'
    for i, (x, y) in enumerate(points):
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{radius}" '
                   f'fill="{MAP_COLORS[colours[i]]}" stroke="#ffffff" stroke-width="2"/>')
        if labels:
            out.append(f'<text x="{x:.1f}" y="{y + radius * 0.32:.1f}" {font} '
                       f'font-size="{radius * 0.78:.0f}" fill="#ffffff">{labels[i]}</text>')
    out.append('</svg>')
    return '\n'.join(out) + '\n'


def draw_graphs(raw):
    # Australia, coloured by Combined on the first test order.
    aus = bm.graph(3, 0)
    first = next(t for t in raw['trials'] if t['degree'] == 3)
    pos = {'WA': (140, 250), 'NT': (300, 120), 'SA': (320, 300), 'Q': (480, 160),
           'NSW': (500, 320), 'V': (420, 430), 'T': (520, 470)}
    points = [pos[name] for name in bm.AUSTRALIA]
    labels = list(bm.AUSTRALIA)
    svg = graph_svg(points, aus['edges'], found_colouring(aus, first['order']), labels, 34,
                    'Australia constraint graph: 7 regions, 9 borders, T has no neighbours')
    with open(os.path.join(FIGURES, 'australia_graph.svg'), 'w') as f:
        f.write(svg)

    # The first complex test graph (seed 20265705), coloured by Combined.
    g = bm.graph(4.5, 0)
    first = next(t for t in raw['trials'] if t['degree'] == 4.5)
    layout = spring_layout(40, g['edges'])
    pad, w, h = 26, 640, 520
    points = [(pad + x * (w - 2 * pad), pad + y * (h - 2 * pad)) for x, y in layout]
    svg = graph_svg(points, g['edges'], found_colouring(g, first['order']), None, 11,
                    f"Random test graph, seed {g['seed']}: 40 nodes, 90 edges, 3 colours")
    with open(os.path.join(FIGURES, 'complex_graph.svg'), 'w') as f:
        f.write(svg)


# ---------------------------------------------------------------- charts

def draw_charts(stats):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.ticker import FuncFormatter

    plt.rcParams.update({'font.size': 10, 'axes.spines.top': False, 'axes.spines.right': False,
                         'svg.hashsalt': 'csp', 'figure.dpi': 150})
    keys = list(LABELS)
    labels = [LABELS[k] for k in keys]
    colours = [STRATEGY_COLORS[k] for k in keys]
    plain = FuncFormatter(lambda v, _: f'{v:,.0f}' if v >= 1 else f'{v:g}')

    def pair_chart(field, title, unit, fmt, filename):
        fig, axes = plt.subplots(1, 2, figsize=(11, 4.2))
        for ax, name in zip(axes, ('australia', 'complex')):
            block = stats[name]
            values = [next(r for r in block['rows'] if r['key'] == k)[field] for k in keys]
            if any(v is None for v in values):
                raise SystemExit(f'{field} missing: run the benchmark with timing first')
            log = name == 'complex'
            heights = [v if (v > 0 or not log) else 0 for v in values]
            bars = ax.bar(labels, heights, color=colours)
            if log:
                ax.set_yscale('log')
                ax.yaxis.set_major_formatter(plain)
            for bar, v in zip(bars, values):
                y = bar.get_height() if v > 0 else (ax.get_ylim()[0] if log else 0)
                ax.annotate(fmt(v), (bar.get_x() + bar.get_width() / 2, y),
                            ha='center', va='bottom', xytext=(0, 3), textcoords='offset points',
                            fontsize=9, fontweight='bold')
            scale = 'log scale' if log else 'linear scale'
            ax.set_title(f"{WORKLOAD_TITLES[name]}\n{block['shared']} shared solved inputs",
                         fontsize=10)
            ax.set_ylabel(f'{title}{unit} ({scale})')
            ax.tick_params(axis='x', labelrotation=15)
            ax.margins(y=0.15)
        fig.suptitle(title, fontweight='bold')
        fig.text(0.5, 0.005, STAT_NOTE, ha='center', fontsize=8, color='#56646d')
        fig.tight_layout(rect=(0, 0.04, 1, 1))
        fig.savefig(os.path.join(FIGURES, filename), metadata={'Software': None})
        plt.close(fig)

    pair_chart('mean_backtracks', 'Mean backtracking steps', '', lambda v: f'{v:,.2f}'.rstrip('0').rstrip('.') if v else '0',
               'backtracks_comparison.png')
    pair_chart('median_us', 'Median execution time', ' (μs)', lambda v: f'{v:,.1f} μs' if v >= 10 else f'{v:.2f} μs',
               'runtime_comparison.png')
    pair_chart('median_checks', 'Median constraint checks', '', lambda v: f'{v:,.0f}',
               'checks_comparison.png')

    fig, ax = plt.subplots(figsize=(8, 4))
    width = 0.38
    for i, name in enumerate(('australia', 'complex')):
        rows = stats[name]['rows']
        xs = [j + (i - 0.5) * width for j in range(len(keys))]
        vals = [next(r for r in rows if r['key'] == k)['completion'] for k in keys]
        bars = ax.bar(xs, vals, width, color=colours, alpha=1 if i else 0.45,
                      edgecolor=colours, label=WORKLOAD_TITLES[name])
        for bar, v in zip(bars, vals):
            ax.annotate(f'{v:.1f}%', (bar.get_x() + bar.get_width() / 2, v), ha='center',
                        va='bottom', xytext=(0, 2), textcoords='offset points', fontsize=8)
    ax.set_xticks(range(len(keys)), labels)
    ax.set_ylim(0, 112)
    ax.set_ylabel('Inputs solved within 250,000 nodes (%)')
    ax.set_title('Completion rate (all 90 inputs per workload; light = Australia, dark = complex)',
                 fontsize=10)
    fig.tight_layout()
    fig.savefig(os.path.join(FIGURES, 'completion_rate.png'), metadata={'Software': None})
    plt.close(fig)


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('results', nargs='?', default=os.path.join(RESULTS, 'raw_results.json'))
    parser.add_argument('--no-charts', action='store_true', help='Skip the matplotlib charts')
    args = parser.parse_args()

    with open(args.results) as f:
        raw = json.load(f)
    os.makedirs(FIGURES, exist_ok=True)
    stats = summarize(raw)
    checks = verification(raw)

    write_csv(stats, os.path.join(RESULTS, 'summary.csv'))
    write_site_data(raw, stats, checks, SITE_DATA)
    draw_graphs(raw)
    if not args.no_charts:
        draw_charts(stats)

    print(f"Python {raw['runtime']['version']} on {raw['runtime']['platform']}, "
          f"timing {'on' if raw['runtime']['timing_enabled'] else 'off'}")
    for name, block in stats.items():
        print(f"\n{name}: {block['shared']} of {block['inputs']} inputs solved by all five")
        print(f"{'version':<14}{'solved':>8}{'mean bt':>12}{'reduct %':>10}"
              f"{'med checks':>12}{'med μs':>11}{'speedup':>9}")
        for r in block['rows']:
            red = '' if r['reduction'] is None else f"{r['reduction']:.2f}"
            us = '' if r['median_us'] is None else f"{r['median_us']:.2f}"
            sp = '' if r['speedup'] is None else f"{r['speedup']:.2f}×"
            print(f"{r['label']:<14}{r['solved']:>5}/{r['total']}{r['mean_backtracks']:>12.2f}"
                  f"{red:>10}{r['median_checks']:>12,.0f}{us:>11}{sp:>9}")
    print(f"\nverification: {checks}")


if __name__ == '__main__':
    main()
