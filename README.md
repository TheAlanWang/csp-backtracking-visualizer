# Backtracking Search for CSPs

An interactive lesson on backtracking search for constraint satisfaction problems, built around colouring the map of Australia.
CS 5800 Algorithms group project, Northeastern University.

**Live site:** 
https://thealanwang.github.io/csp-backtracking-visualizer/

## What's on the page

1. **The problem**: three applications of CSPs, then colour the map yourself. Conflicts and dead ends are explained as you go.
2. **Pruning and backtracking**: why three colour checks rule out 81 maps.
3. **Visualizer**: step through the search with the map, the search tree and the pseudocode in sync.
   - Maps: Australia, a triangle (no solution with 2 colours) and a 6-node wheel (needs 4 colours)
   - Strategies: fixed order, MRV, MRV + degree, forward checking, and all three combined
   - 2, 3 or 4 colours, and a variable order you can rearrange
   - Counters: search nodes (recursive calls), value checks (candidate colours tested) and backtracks (accepted assignments later undone)
4. **Correctness**: the loop invariant, soundness and completeness.
5. **Cost**: O(dⁿ · Δ) time and O(n) space, derived from the code.
6. **Strengths and limitations**: pruning, unsolvable inputs, thrashing and variable order.
7. **Smarter search**: MRV, the degree heuristic and forward checking.
8. **Results**: 900 solver runs on the Australia map and 40-node random graphs.

## Keyboard

| Key | Action |
| --- | --- |
| `←` / `→` | Previous / next step |
| `Space` | Play / pause |
| `Home` / `End` | First / last step |

## Run locally

It is a static site with no build step:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Files

```
index.html       page content
live-demo.html   full-screen live demo used in the presentation (press F for fullscreen)
styles.css       styles, light and dark theme
js/solver.js     backtracking search, recorded step by step
js/graphs.js     constraint graphs
js/australia-map.js  Australia outlines (Natural Earth)
js/views.js      SVG map and search tree
js/app.js        page interactions
```

## Team Members

Yun Xin, Zhaoming Chen, Ni Li, Hao Wang, Xiao Yang and Yue Chen.

## Credits

Map outlines: Natural Earth (public domain). ACT is drawn as part of NSW, as in Russell and Norvig, Ch. 6.

## Reference

Russell and Norvig, *Artificial Intelligence: A Modern Approach*, 3rd edition, Section 6.3.
