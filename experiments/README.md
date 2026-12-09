# Experimental Evaluation of Backtracking Optimizations

This folder holds the experiment behind chapter 8 of the site: a Python benchmark that compares plain backtracking with the three optimizations from chapter 7 on graph 3-colouring.

The goal is to measure practical performance. None of the optimizations changes the exponential worst-case complexity, and the experiment does not try to show otherwise.

## Research questions

1. Do the optimization strategies reduce backtracking?
2. Does less backtracking lead to faster execution?
3. How do the strategies behave on a simple problem compared with a harder one?
4. Does combining all three strategies improve overall performance?
5. Do the optimized solvers still return valid solutions?

## Baseline algorithm

The baseline is the recursive backtracking algorithm from chapter 2:

```python
def backtrack(assignment):
    if len(assignment) == len(VARS):
        return assignment
    var = VARS[len(assignment)]
    for val in DOMAINS[var]:
        if conflict(var, val, assignment):
            continue
        assignment[var] = val
        result = backtrack(assignment)
        if result:
            return result
        del assignment[var]
    return None

def conflict(var, val, assignment):
    return any(assignment.get(n) == val for n in NEIGHBORS[var])
```

It uses a fixed variable order and a fixed colour order, checks each candidate colour against the already assigned neighbours, and stops at the first valid solution. The benchmark adds counters and a node limit around this logic without changing the search.

## Optimization strategies

**MRV (minimum remaining values).** Pick the unassigned variable with the fewest legal colours left, so the variable most likely to fail is handled first (fail-first). Without forward checking, the legal colours are recomputed from the current assignment. With forward checking, they are read from the maintained domains.

**Degree heuristic.** Used only to break MRV ties: among variables with the same number of legal colours, pick the one with the most unassigned neighbours. It is never tested on its own.

```python
degree = sum(1 for n in neighbors[v] if n not in assignment)
key = (remaining, -degree)
```

**Forward checking.** After assigning a colour, remove it from the domains of the unassigned neighbours. If a domain becomes empty, abandon the branch at once. On backtracking, put every removed colour back. The benchmark restores domains in the original colour order, so colour order is not an uncontrolled variable.

```python
def forward_check(var, color):
    changed = []
    for n in neighbors[var]:
        if n not in assignment and color in domains[n]:
            domains[n].remove(color)
            changed.append(n)
            if not domains[n]:
                return False, changed
    return True, changed
```

**Combined.** MRV with the degree tie-breaker chooses the next variable, and forward checking maintains the domains. The maintained domains also let MRV read the remaining colours directly instead of recomputing them.

## Five solver versions

| Version | Key in code | Variable selection | Forward checking |
| --- | --- | --- | --- |
| V1 Baseline | `basic` | Fixed order | No |
| V2 MRV | `mrv` | Fewest legal colours | No |
| V3 MRV + degree | `mrvdegree` | MRV, degree as tie-breaker | No |
| V4 FC only | `fc` | Fixed order | Yes |
| V5 Combined | `combined` | MRV, degree as tie-breaker | Yes |

All five run inside one recursive `solve()` function with shared instrumentation. No other techniques (LCV, AC-3 and so on) are included.

## Workloads

| | Simple | Complex |
| --- | --- | --- |
| Graph | Australia map | Seeded random graphs |
| Nodes | 7 | 40 |
| Edges | 9 | 90 |
| Colours | 3 | 3 |
| Graphs | 1 | 30 |
| Variable orders per graph | 90 | 3 |
| Test inputs | 90 | 90 |
| Solver runs (× 5 versions) | 450 | 450 |

That gives 900 solver configurations, not counting repeated timing runs.

### Simple: the Australia map

Variables WA, NT, SA, Q, NSW, V and T, with the nine borders WA–NT, WA–SA, NT–SA, NT–Q, SA–Q, SA–NSW, SA–V, Q–NSW and NSW–V. Tasmania has no neighbours. The one map is solved in 90 distinct initial variable orders (out of 7! = 5,040), so no single order decides the result. This workload asks whether optimization pays off on a small problem, or whether its overhead outweighs the search it saves.

### Complex: 40-node random graphs

Thirty graphs, each with 40 nodes, 90 edges and 3 colours, for an average degree of 2 × 90 / 40 = 4.5. Each graph is solved in 3 initial variable orders, giving 90 inputs.

**Why 90 edges.** For ordinary random graphs, 3-colouring is hardest near an average degree of about 4.7. With fewer edges the baseline solves the graphs easily, and with more edges random graphs are usually not 3-colourable. An average degree of 4.5 puts the workload just below that threshold. That threshold only motivated the choice. It does not prove that our planted-solution graphs are hardest at this density.

### Deterministic graph generation

`graph()` in `benchmark.py` builds each complex graph from a fixed seed with a 32-bit linear congruential generator, so every run produces exactly the same inputs:

1. Create 40 vertices.
2. Shuffle a balanced planted 3-colouring onto them.
3. List every vertex pair whose planted colours differ.
4. Shuffle that list with the same generator.
5. Keep the first 90 pairs as edges (all distinct).
6. Build the adjacency lists.
7. Assert that the planted colouring is valid.

The seeds run from 20265705 to 20265734. Variable orders come from `order_for()`, seeded from the graph seed and the order index. The planted colouring only guarantees that every input is solvable. It is never passed to a solver.

## Controlled variables

All five versions get the same graphs, the same initial variable orders, the same colour order, the same stopping rule (first solution), the same 250,000-node limit and the same counter definitions. The dynamic strategies use the shared initial order as their final tie-breaker. No graph is altered or selected to favour a strategy.

The two workloads differ in both size and structure. The experiment therefore compares two workloads. It does not isolate the effect of node count alone.

## Metrics

**Backtracking steps.** Accepted assignments that are later undone because the branch failed, including assignments undone right after forward checking empties a domain. Candidate colours rejected before assignment are not counted, and neither is the unwinding after the node limit is hit. Reported as a mean.

**Execution time.** Measured with `time.perf_counter_ns`. Each input gets one warm-up run per version and then three timing batches. Each batch repeats a solver until at least 1 ms has passed, and the order of the five versions rotates from batch to batch. An input's time is the median of its three per-batch averages. Each version's figure is the median over shared solved inputs, and the five versions are ranked by it within each workload (1 = fastest). The tables report this rank rather than absolute times, which depend on the machine and the language runtime; the measured times are kept in `results/raw_results.json`. Solver setup and instrumentation are inside the timed region. Graph generation and verification are outside it. The Python version and platform are saved with the results.

**Constraint checks.** Colour comparisons against assigned neighbours, legal-colour checks during MRV selection, and neighbour-domain checks in forward checking. Degree calculations and domain restoration are not counted, so this is a specific operation count, not total work. Reported as a median.

**Completion rate.** The share of inputs solved within the 250,000-node limit. Each run ends in one of three statuses: `solved`, `limit` (search limit reached) or `unsolvable`. Every input is known to be solvable, so hitting the limit is never recorded as unsolvable.

## Statistical method

An input is *shared* when all five versions solve it. For paired comparisons:

- mean backtracks, median time and median constraint checks use shared solved inputs only;
- completion rates use all 90 inputs of a workload.

Runs that stop at the node limit are never included in the performance statistics, and they are never replaced with zeros. Backtracking reductions are computed from the unrounded means relative to the baseline. These are workload-level statistics, not guarantees for individual graphs.

## Correctness verification

`verify()` checks every returned colouring on its own, outside the solver. A colouring is valid when every vertex has a colour, every colour is one of the three allowed values, and the two ends of every edge differ. Each run is then counted as valid, invalid or stopped at the search limit.

## Results

Measured with timing enabled on Python 3.13.1, macOS 15.7 (Apple M3). Every number below comes from [`results/raw_results.json`](results/raw_results.json) through `summarize_results.py`.

> Backtracks and runtime are compared on shared solved inputs; completion rates use all 90 inputs.

### Simple case: Australia map

All 90 inputs were solved by all five versions (90 shared solved inputs).

| Version | Mean backtracks | Median constraint checks | Runtime rank | Solved | Completion rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 2.73 | 16 | 1 | 90/90 | 100.0% |
| MRV | 0 | 61 | 4 | 90/90 | 100.0% |
| MRV + degree | 0 | 79 | 5 | 90/90 | 100.0% |
| FC only | 2.06 | 9 | 2 | 90/90 | 100.0% |
| Combined | 0 | 9 | 3 | 90/90 | 100.0% |

### Complex case: 40-node random graphs

51 of the 90 inputs were solved by all five versions, so the backtrack, check and runtime-rank columns describe those **51 shared solved inputs**, not the whole workload. The Solved and Completion rate columns use all 90 inputs.

| Version | Mean backtracks | Median constraint checks | Runtime rank | Solved | Completion rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 74,508.08 | 221,302 | 5 | 51/90 | 56.7% |
| MRV | 22.25 | 2,362 | 2 | 90/90 | 100.0% |
| MRV + degree | 5.67 | 2,815 | 3 | 90/90 | 100.0% |
| FC only | 3,272.33 | 4,191 | 4 | 90/90 | 100.0% |
| Combined | 5.67 | 90 | 1 | 90/90 | 100.0% |

Runtime rank: 1 = lowest median execution time within the workload.

### Mean backtrack reduction relative to Baseline

Computed from the unrounded means.

| Version | Australia | Complex |
| --- | ---: | ---: |
| MRV | 100.00% | 99.97% |
| MRV + degree | 100.00% | 99.99% |
| FC only | 24.80% | 95.61% |
| Combined | 100.00% | 99.99% |

### Correctness verification

| Metric | Result |
| --- | ---: |
| Total solver configurations | 900 |
| Valid solutions | 861 |
| Search limit reached | 39 |
| Invalid solutions | 0 |

All 39 search-limit stops are Baseline runs on the complex workload. Every input is known to be solvable, so these are runs that ran out of budget, not unsolvable graphs. None of the 861 returned colourings breaks a constraint.

### Timing stability

A second timed run on the same machine (not archived) gave the same runtime ranking in both workloads. The archived file is the first run. Absolute times differ between machines and language runtimes, which is why only the ranking is reported.

## Analysis

**Small problems: optimization is not always worth it.** On Australia every version solves every input, and MRV, MRV + degree and Combined bring mean backtracks to zero. Yet the baseline is the fastest version, with FC only essentially tied, and MRV, MRV + degree and Combined are all slower. The search is so small that the cost of choosing a variable outweighs the few backtracks saved. Without forward checking, MRV recomputes the legal colours of every unassigned variable at each step, which shows up as 61 and 79 median checks against the baseline's 16.

**MRV: better variable order.** On the complex graphs MRV cuts mean backtracks from about 74,508 to 22.25 and runs far faster than the baseline on the shared inputs. Handling the most constrained variable first exposes dead ends near the top of the tree, where they are cheap.

**MRV + degree: better tie-breaking, but not faster here.** Adding degree as the tie-breaker lowers mean backtracks further, from 22.25 to 5.67 (about 74.5% fewer). It also raises median checks from 2,362 to 2,815, and it runs slower than MRV. Fewer backtracks did not mean faster execution: computing degrees costs more than the backtracks it saves on this workload.

**Forward checking: earlier failure detection.** FC only reduces mean backtracks by 95.6% and runs much faster than the baseline, though it is the slowest of the four optimized versions. It still uses the fixed variable order, so it backtracks far more than the MRV versions (3,272 against 22.25). This ranking holds for this workload and is not a general claim about the strategies.

**Combined: the strategies complement each other.** Combined has the same mean backtracks as MRV + degree (5.67), but its median checks fall from 2,815 to 90, because forward checking keeps the domains up to date and MRV reads the remaining colours directly instead of recomputing them. It is the fastest of the five versions on the complex graphs. Identical mean backtrack counts do not by themselves show that the two versions explore identical search trees.

**Completion.** Within the 250,000-node limit the baseline solves 51 of the 90 complex inputs (56.7%). All four optimized versions solve all 90.

### Answers to the research questions

1. Yes. Every optimized version reduces mean backtracking on both workloads, by 95.6% to 99.99% on the complex graphs.
2. Not always. On Australia the versions with zero backtracks are slower than the baseline, and on the complex graphs MRV + degree backtracks less than MRV but runs slower.
3. On the small map the overhead dominates and the baseline is fastest. On the 40-node graphs the reduced search dominates, and every optimized version is much faster than the baseline.
4. Yes on the complex workload: Combined is the fastest version and needs the fewest checks. On Australia it is slower than the baseline.
5. Yes. All 861 returned solutions are valid, and none is invalid.

## Limitations

- The results cover two workloads built for this project: one 7-node map and 30 planted 3-colourable random graphs. Other graph families, sizes or densities may behave differently.
- The two workloads differ in both size and structure, so the comparison does not isolate the effect of size.
- Complex-workload performance statistics use the 51 inputs the baseline could solve. Those are likely the easier inputs for the baseline, so the true gap on the whole workload is probably larger than these numbers show.
- Times are for this Python implementation on one machine. They include interpreter overhead, and constraint checks count specific operations rather than total work.
- The experiment measures practical performance only. Graph 3-colouring is NP-complete, and none of the strategies changes the exponential worst case.

## Conclusion

The worst-case complexity remains exponential, but these optimizations can significantly improve practical performance on harder instances.

## Files

```
experiments/
├── README.md              this document
├── benchmark.py           graph generation, the five solvers, timing, verification, JSON export
├── summarize_results.py   summary CSV and the Markdown result tables from the JSON
└── results/
    ├── raw_results.json   every input and run, with timing (the archived run above)
    └── summary.csv        one row per workload and version
```

Both scripts use only the Python standard library.

## Reproducing the experiment

Run from this folder with Python 3.10 or newer:

```bash
mkdir -p results
python3 benchmark.py > results/raw_results.json
```

The deterministic metrics (backtracks, checks, nodes, statuses, solutions) are identical on every run. To reproduce only those and skip the timing batches:

```bash
python3 benchmark.py --skip-timing > results/raw_results.json
```

Timings depend on the machine and Python version, so they vary a little between runs.

To export `results/summary.csv` and print the result tables:

```bash
python3 summarize_results.py
```
