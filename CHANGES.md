# CHANGES

2026-11-04 [note] Surveyed cmps-people.ok.ubc.ca/ylucet/DS (Galles/Lucet): 50 pages, all load with no JS errors; controls inventoried in PLAN.md appendix A

2026-11-04 [plan] Drafted PLAN.md v0: own rebuild, step-snapshot engine, SVG, static hosting, Stack then BST as slices; 16 open questions before any code

2026-11-04 [decision] Answers recorded in BRIEFING.md and PLAN.md §11: Svelte 5, Netlify + <name>.pisan.me, MIT/CC BY 4.0, toggles (CLRS default), all additions, no deadlines

2026-11-04 [plan] Starting Phase 0 (scaffold, CI, Netlify config) and Phase 1 (Stack array vertical slice); working name Stepwise until a name is chosen

2026-11-04 [code] Phase 0: Svelte 5 + Vite + TS (strict), ESLint/Prettier, Vitest + fast-check, Playwright 1.63 + axe, netlify.toml, GitHub Actions CI

2026-11-04 [code] Phase 1 engine: generator ops yield snapshot steps; timeline with detail levels and history truncation; seeded RNG; examples as ops list in URL

2026-11-04 [code] Phase 1 UI: SVG scene tween by shape id, pan/zoom, transport, narration, pseudocode, variables, history, examples, learn tabs, themes, embed mode

2026-11-04 [code] Stack (array) live: top convention toggle (count vs index), capacity, layout; 6 curated examples; concept page in Yusuf's voice; 22 unit + 31 e2e tests

2026-11-04 [decision] Desktop layout puts narration, pseudocode and variables in a sticky right column so stage, controls and explanation fit at 1366x768

2026-11-04 [decision] Name is StepWise (capital W); final URL https://stepwise.pisan.me; Netlify site stepwise-pisan-labs connected, publishing locked by Yusuf for now

2026-11-04 [code] Prep for parallel agents: registry auto-discovers src/viz/*/index.ts, E2E_PORT env, browser test that covers every visualization, arrow head option

2026-11-04 [decision] Logo A (staircase of array cells, amber "current step" cell) applied after the 15-minute window; B and C kept in session notes; switch via public/favicon.svg and src/ui/Logo.svelte

2026-11-04 [note] stepwise.pisan.me set as primary domain on Netlify site stepwise-pisan-labs; Cloudflare CNAME created (DNS only) via claude-built-apps "Set Netlify domain" workflow

2026-11-04 [note] Three agents surveyed VisuAlgo, csvistool (Georgia Tech CS 1332) and Coddy; comparison and borrowed ideas in PLAN.md 3.3 (Coddy details are from search summaries: bot wall)

2026-11-04 [plan] PLAN v2: lessons, Big-O self-tests, practice sets, trace table, code tabs and URL proposals, build in waves of parallel agents; catalog grows to 108 pages (16 advanced)

2026-11-04 [decision] No answers to PLAN v2 questions within 15 minutes; all recommendations adopted (code tabs in 3 languages, per-page URLs, lessons, practice in wave 2, advanced in wave 4, English only, no code tracing, 4 agents, 2 pathways, feedback link, UTC+1)

2026-11-04 [code] Engine for wave 1: plain-English pseudocode, Big-O self-test rows, presets, code tabs (Python/Java/C++) run against the model in src/viz/code.test.ts; stricter conformance checks

2026-11-04 [code] UI for wave 1 features: Big-O tab (hidden answers, Watch it), code panel views (pseudocode, plain English, Python, Java, C++), presets (Start over with), Show me links, concept checks, lesson deep links (?lesson=)

2026-11-04 [code] Fix: long code lines widened the page on desktop (grid tracks now minmax(0, 1fr); cards may shrink); test covers it

2026-11-04 [code] Per-page URLs: /<id>/ pages prerendered with their own title, description, preview tags and canonical URL; state in the hash; old #/ links redirect; visualizations load on demand; sitemap and robots.txt

2026-11-04 [decision] Deploys only on request: work goes to dev (CI runs there), main = what Netlify publishes, moved with `git push origin dev:main` when Yusuf says deploy (15 credits each); adopted after the 15-minute window

2026-11-04 [code] Trace tab (one row per step, jump, copy as CSV or Markdown), prefilled GitHub feedback link on every page, catalog search with Data structures / Algorithms pathways, advanced and ready-only filters

2026-11-04 [code] Typed operation scripts in the History tab (edit and replay, line-numbered errors), -/+ speed keys, embed options (fixed theme, autoplay) in the link and the embed-code builder

2026-11-04 [code] Canonical versions of shared changes the agents duplicated: buttons with several values (ControlButton.args names), circles styled like cells, wrapped code blocks on concept pages; agents asked to merge dev

2026-11-04 [note] GitHub Issues turned on for pisan-labs/visualizing-data-structures; the per-page feedback link now works

2026-11-04 [code] Merged wave 1A: binary tree and traversals, BST (tidy binary-tree layout in src/layouts); "More operations" fold-out for less common buttons; desktop stage sized to keep playback in view; shared browser test race fixed; ESLint skips agent worktrees

2026-11-04 [code] Merged wave 1B: singly, doubly and circular linked lists, cycle detection (Floyd), linked-nodes layout in src/layouts/linked.ts; pointer dots drawn without a ring

2026-11-04 [code] Practice sets: seeded, browser-graded questions (choice, number, sequence) with Show me; assignment links (#practice=<seed>&n=); stack has 4 question kinds; shape drawing moved to Shapes.svelte; practice is part of the definition of done

2026-11-04 [code] Presentation mode: Present button hides site chrome, tabs and options, enlarges narration, code and variables, goes full screen; Escape leaves

2026-11-04 [code] Merged wave 1C: array queue and deque, dynamic array, sorted array, list-based stack, queue and deque (node-chain layout in src/layouts/node-chain.ts), with practice sets

2026-11-04 [code] Practice pictures crop to the drawn shapes (shapesBounds), so space a view reserves for animation no longer shows as blank bands; Vitest per-test timeout raised to 60 s for heavy property tests

2026-11-04 [code] Merged practice sets for binary-tree (traversals, level-order build, call-stack depth, queue size) and bst (height, delete replacement, select/rank, search path)

2026-11-04 [code] Fixed dev CI (red since the Practice tab): six tabs overflowed phones by 37 px with CI's wider font; tabs now go in rows of three in a narrow card, and the screen-fit test also runs with a wide font

2026-11-04 [code] Practice pictures scale to 0.8 to 1.25 px per unit where the screen allows: deep trees and tall stacks get more height, small lists are no longer blown up

2026-11-04 [code] Compare mode: /<page>/#compare=<other> runs the same operations on two pages side by side (each keeps its options; a side that finishes an operation waits); Compare menu lists same-family pages that can run this page's main operation

2026-11-04 [decision] Operations run while playback is going now queue after the last operation instead of replacing the queued ones; when paused they still replace what follows (as after an undo)

2026-11-04 [code] Merged wave 1D: linear and binary search (5 variants, refuses unsorted input), bubble, cocktail, selection, insertion, shell, merge, quick sort, quickselect; bars layout in src/layouts/bars.ts; all with practice

2026-11-04 [code] Scripts read a one-value, non-bulk operation the way its button does ("load 5 3 8 1" is one load); phones give the zoom buttons their own strip above the drawing

2026-11-04 [code] Merged wave 2E: AVL, red-black (CLRS cases, NIL leaves, black-height), splay (zig, zig-zig, zig-zag), treap (seeded or typed priorities); all with practice

2026-11-04 [decision] deriveSeed mixes the seed before the operation index: nearby seeds shared numbers (set 12346 repeated a question of set 12345). Random runs change; the two examples whose prose quotes random counts got new seeds that keep the same numbers

2026-11-04 [code] Long pseudocode scrolls inside the side column on desktop and follows the current line; long lines wrap at their indent instead of scrolling one by one on phones

2026-11-04 [code] Merged wave 2H: separate chaining, open addressing (linear, quadratic, double; tombstones), buckets, rehashing with amortized cost, LRU cache; all with practice

2026-11-04 [code] Fixed the intermittent doubly-linked-list conformance failure: insertAt at the end cited a sentinel-only pseudocode line with the sentinel off; regression test added

2026-11-04 [code] Presets receive the page's current settings (optional third argument), so a preset can suit them

2026-11-04 [code] Printable concept pages: a Print button on the Learn tab; print styles keep the title, explanation and checks in light colors and drop the drawing, controls and site chrome

2026-11-04 [doc] BRIEFING.md brought up to date: code tabs, practice sets and concept checks, instructor tools; the site is not published until the first deploy

2026-11-04 [decision] Yusuf approved session-relay (hourly reports only when there is news, daily handover check, fresh session when worthwhile); set up when wave 2 (G, F, I, J) is merged

2026-11-04 [decision] session-relay settings: Europe/Berlin; handover check 15:56, session start 16:52 (Yusuf's 5pm); hourly check at :46; HANDOFF.md at the repo root; the handoff is a commit on dev, not a PR

2026-11-04 [decision] All development moved from dev to main (consistent with Yusuf's other projects); dev retired; Yusuf deploys to Netlify by hand for now. session-relay's handoff commit goes on main

2026-11-04 [code] Merged wave 2F: B-tree (CLRS, t = 2 to 4, delete cases named), 2-4 tree (transfer, fusion), B+ tree (copy up vs push up, range over linked leaves), skip list (seeded coin flips); multiway layout in src/layouts/multiway.ts; all with practice

2026-11-04 [code] Fixed a B-tree conformance failure: a repeated insert with split-on-the-way-up returned the old state after showing the working copy; regression test added

2026-11-04 [code] Merged wave 2I: factorial (plain, tail, tail-call optimised), reversing a string, Fibonacci call tree with memo, recursion tree vs memoized DAG, N-Queens, backtracking (subsets, permutations, pruning); call stack and recursion tree layout in src/layouts/calls.ts; all with practice

2026-11-04 [code] Merged wave 2G: binary heap (CLRS max-heap, 1- or 0-based, two builds), leftist, skew, binomial queue, Fibonacci heap (consolidate, cascading cuts, potential), heap sort; heap and forest layouts; all with practice

2026-11-04 [code] Merged wave 2J: dynamic programming (Fibonacci, making change, LCS, edit distance, 0/1 knapsack) with a table layout in src/layouts/table.ts; counting, radix and bucket sort; all with practice

2026-11-04 [code] A page being replaced no longer rewrites the address after it is gone, and hash navigation reads the address it went to (a fast jump to #practice could lose the set); the B-tree readability test waits for animation to finish

2026-11-04 [doc] HANDOFF.md added for session-relay: hourly status report only when something is new, handover check 15:56 and session start 16:52 Europe/Berlin; routines trig_01YFFf7haBUVw55QnJE6zbfH, trig_019edEXqKvVwcMM1CsPVQpUD, trig_014pSjnKeCWEgQXUWgZECJGR

2026-11-04 [code] Merged wave 3K: graph model and one-line parser (edge list, adjacency list, matrix) in src/viz/_graph/, graph layout with state panels in src/layouts/graph.ts, graph representations, BFS and DFS; all with practice

2026-11-04 [decision] Compare mode pairs pages only when the second runs the first's main operation and one more from its main row ("clear" aside): sharing only "load" (a sort and a search, BFS and the representations page) no longer counts

2026-11-04 [code] The operation input widens on pages that take long input (graph text, strings to search)

2026-11-04 [code] CI run 31 failed on the skip list's "down" layout readability check on desktop (8.99994 px against 9 with CI's font); the check now applies on phones, which the layout is for. The short laptop stage is a known rough edge in HANDOFF.md

2026-11-05 [code] Merged wave 3L: brute-force search, KMP (prefix function or failure function), Boyer-Moore (Horspool or bad character plus good suffix), Rabin-Karp (rolling hash, spurious hits); alignment layout in src/layouts/align.ts; all with practice

2026-11-05 [code] Merged wave 3N: Dijkstra (CLRS decrease-key or lazy heap; refuses negative edges), Bellman-Ford (negative cycles drawn), DAG shortest and longest paths, Floyd-Warshall with path reconstruction; all with practice

2026-11-05 [code] Adjacency-matrix cells get their own id segment: a vertex named c or r made a cell's id equal a header's (found by the shortest-paths agent); regression test added

2026-11-05 [code] Merged wave 3R: prefix sums and sparse tables (range-queries), Fenwick tree (low bit shown in binary), segment tree with lazy propagation; columns layout in src/layouts/columns.ts; all with practice

2026-11-05 [code] Merged wave 3M: trie (pruning or lazy delete), compressed trie (splits and merges named), Huffman coding (forest priority queue, tie rule setting, encode and decode); trie layout in src/layouts/trie.ts; all with practice

2026-11-05 [code] The code-tab test's random scripts also try words that share prefixes, so word pages (tries) exercise edge splits in all three languages

2026-11-05 [decision] First handover moved to 06:50 at Yusuf's request (context at 80%, nothing running); the session-start routine now looks only for a marker commit made since 15:30 that day, so an early handover cannot start a second session at 16:52

2026-11-05 [note] Session session_01JyJzMZHCY1tEoov2vYAuJv took over the relay at 06:49 and moved the three StepWise routines; wave 4 started with four agents (13 pages), paused as WIP at the usage limit

2026-11-05 [code] Merged wave 4B: connected components (BFS, DFS or union-find), bipartite check (odd cycle drawn on failure), topological sort by in-degree (FIFO or smallest-first; cycle named); all with practice

2026-11-05 [code] Merged wave 4A: Prim (decrease-key or lazy), Kruskal (sorted edges, union-find forest, rejected edges dashed), disjoint sets (rank, size or naive; compression, halving or none); Prim and Kruskal share a start graph for compare mode

2026-11-05 [code] Merged wave 4D: memory model (frames, heap, aliasing; Python/Java or C++ setting), Big-O growth lab, recurrences and the Master theorem (recursion tree, CLRS or simplified cases), bitmasks and subsets

2026-11-05 [code] Merged wave 4C: topological sort by DFS (same start DAG as the in-degree page), SCC (Kosaraju or Tarjan, condensation graph), cut vertices and bridges (d/low, root rule); main now holds 87 of 108 pages

2026-11-05 [code] The "Show me" e2e checks share tests/e2e/helpers.ts showMe(): playback can end before the test looks for Pause (Boyer-Moore flaked in 4 agent runs), so a timeline that changed and stands at its end also counts

2026-11-05 [code] Merged wave 4H: convex hull (Graham, monotone chain, gift wrapping), polygon algorithms (shoelace, ray casting or winding, convexity), 2D change of coordinates, 2D rotation and scale; shared src/layouts/plane.ts; main holds 91 of 108 pages

2026-11-06 [code] Merged wave 4E (grid BFS, A* with heuristic and weight settings, suffix array with LCP; src/layouts/grid.ts), 4F (max flow and min cut, bipartite matching, min-cost flow; src/viz/_flow/) and 4G (Hungarian weighted matching, blossom general matching, 2-SAT); main holds 100 of 108 pages

2026-11-06 [code] The skip-list reference property test failed once on 5 November: no counterexample in 2000 more cases, but it takes 15 s alone and about 42 s under load against the 60 s default timeout; it now has an explicit 180 s budget

2026-11-06 [code] Merged wave 4J: suffix tree (naive insertion or Ukkonen with active point and suffix links), NP-completeness reductions map (five steppable reductions with certificate checks); main holds 102 of 108 pages

2026-11-06 [code] Merged wave 4K: traveling salesperson (tree walk, nearest neighbour, Held-Karp, 2-opt), minimum vertex cover (matching, greedy, exact), Steiner tree (metric-closure approximation, exact); src/viz/_approx/kit.ts; main holds 105 of 108 pages

2026-11-06 [code] tests/e2e/dfs.spec.ts readability check polls its text heights: right after stepping back, fading-in shapes measure 0 px (flaked once under full-suite load)

2026-11-06 [code] Merged wave 4I: 2D rotation and translation (homogeneous or 2x2 plus offset), 3D rotation and scale (isometric or oblique), 3D change of coordinates; src/layouts/space.ts; all 108 catalog pages are on main

2026-11-06 [code] Arrow lines take their role colour (found, new, done thicker, compare, visit, remove) with matching heads; the preset select cannot widen past the screen; sizes: [] hides the preset size select. The {A} leftover check stays strict: it also catches a missing $ such as {CAPACITY}

2026-11-06 [code] Eight group roles g1 to g8 (GroupRole, groupRole(k)) with their own colours in the light, dark and contrast themes; connected components, SCC and 2-SAT use them instead of cycling five state colours

2026-11-06 [code] Axe scans wait for the drawing to settle (tests/e2e/helpers.ts settled()): the factorial contrast scan failed once under load on phone, likely a shape caught mid-fade, and passed 8 of 8 alone; all 372 axe tests pass

2026-11-06 [code] A polygon shape kind (filled area, tinted by role, drawn behind lines; corners interpolate when their count matches); drawPolygon takes fill; the polygon page tints the polygon and each shoelace triangle

2026-11-07 [decision] Handover at Yusuf's request (context about 50%, no agents running); the previous session starts the next one at once

2026-11-07 [note] Session session_01JyJzMXcc2unSAwN88hsew5 took over at 08:00 and moved the three relay routines; Netlify auto-publishing is unlocked again (the live site still served a build from early 5 November)

2026-11-07 [decision] Small drawings on laptops: Yusuf chose option 3 (a taller desktop stage first, then views that lay out for the stage); stage 305 to 387 px, Options in the side column, view(step, settings, stage) used by the 26 graph pages

2026-11-07 [plan] Wave 5, automata and computability (PLAN.md section 13): 17 pages in three waves, Sipser conventions, a typed machine format; defaults taken at 08:45 with no answer

2026-11-07 [code] Automata groundwork: src/viz/_automata (model, subset construction, minimization, regex and Thompson, text format), state diagrams (src/layouts/automaton.ts), a tape layout, curved arrows (ArrowShape.via)

2026-11-07 [decision] Deploys: work goes to next; main (which Netlify publishes, 15 credits each) fast-forwards to next daily at 17:27 Europe/Berlin or when Yusuf says "deploy"

2026-11-07 [decision] Yusuf confirmed the automata defaults (PLAN.md decisions 29 to 33)

2026-11-07 [code] Merged wave 5A: dfa, nfa, nfa-to-dfa, dfa-minimization, regex-to-nfa, turing-machine (src/viz/_turing); the agents recommend moving their page kits (dfa/kit.ts, nfa-to-dfa/kit.ts) and label placement into the shared automata code

2026-11-07 [decision] Catalog thumbnails: Yusuf chose animated SVG drawn from data over GIF (all themes, about 1.5 KB a page), left of each title, play on hover or focus, text stripped; pilot family Trees

2026-11-07 [code] Trees thumbnails: VizDef.preview names an example; src/render/preview.ts strips it to shapes in one frame; prerender writes dist/previews.json and the dev server makes it on request

2026-11-07 [code] Thumbnails for all 108 pages; posters show the fullest frame; input and output boxes always hidden; no arrowheads in thumbnails; graph and geometry pages hide side tables and matrix brackets

2026-11-07 [code] Merged the grammar pages (cfg-derivation, cyk) and src/viz/_grammar (parser, CNF with stages, CYK, derivation search, Chomsky level of a grammar)

2026-11-07 [code] Option 3 step 2: 15 more pages arrange their parts for the stage (src/viz/_stage/arrange.ts, src/viz/_dp/strip.ts); 27 others left as they read fine or their layout sets the scale

2026-11-07 [code] Merged the consolidated automata code: shared page kit, panels, one label placement in drawAutomaton (label collisions on the six pages from thousands to 51), tape and trace layouts, regex and Thompson fixes, set notation allowed by the conformance check

2026-11-07 [code] Merged wave 5B: pda (src/viz/_automata/pda.ts, nondeterminism by breadth-first search with a 200-configuration cap) and chomsky-hierarchy (classify a grammar level by level, place 11 languages with their reasons); wave 5B is done

2026-11-07 [code] Merged main (catalog thumbnails, PR #1) into next; previews for the 10 automata and grammar pages; thumbnails drop arrowheads on curved arrows too

2026-11-07 [note] No handover at the 15:56 check: context about 18% after a compaction (the 55% first given was from before it)

2026-11-07 [note] The 17:27 daily deploy was blocked by the session's auto-mode permission check (production deploy); main stays at 92b03fe until Yusuf decides

2026-11-07 [code] Merged dfa-to-regex (wave 5C): state elimination through a GNFA; settings rip order (name, fewest paths first) and simplification (empty-set and epsilon identities, none)

2026-11-07 [code] Merged product-construction (wave 5C): union, intersection, difference, symmetric difference and complement of two DFAs, drawn as a grid of pairs; input A | B

2026-11-07 [note] Deployed at 18:45 on Yusuf's "deploy": main fast-forwarded 92b03fe..acb0ea6 after CI run 75 passed; live bundle matched the local build and all 120 pages return 200

2026-11-07 [decision] Chomsky hierarchy opens on the whole map (all 11 languages placed); default taken at 19:03 with no answer, undo by saying "empty map back"

2026-11-07 [code] VizDef.opening: an example a page runs on arrival when the link has none (src/ui/VizPage.svelte); the conformance check replays it with default settings

2026-11-07 [code] Merged mealy-moore (wave 5C): Mealy and Moore runs with aligned output tapes, conversion both ways one move or split per step, Convert back for the round trip

2026-11-07 [code] Merged pumping-lemma (wave 5C): regular and context-free pumping lemmas as a game, roles prove or defend, p from 2 to 5, nine languages; the adversary tries every split with i up to 5

2026-11-07 [note] Deployed at 20:00 on Yusuf's "deploy": main fast-forwarded acb0ea6..381c171 after CI run 78 passed; live bundle matched the local build, all 122 pages return 200, chomsky-hierarchy opens on the whole map

2026-11-07 [code] Merged halting-problem (wave 5C): diagonalization on a table of six toy programs (every cell a computed run with a cycle check), A_TM or HALT framing, D on its own description, runs and reductions; opens on the built table

2026-11-07 [code] Merged multitape-tm (wave 5C): 2 or 3 tapes, Sipser's one-tape simulation with scans and shifts, both move counts side by side

2026-11-07 [code] Conformance check runs presets at size 5 when a page sets sizes: [] (as the page does); it skipped them before

2026-11-07 [code] Merged regex-engines (wave 5C): backtracking (choice stack, dead ends, 100,000-step cap) against Thompson NFA simulation on one NFA; Grow charts both on a log scale; wave 5C and the 17 automata pages are done

2026-11-07 [code] dfa-to-regex e2e: the readability check waits for the drawing to settle; its count only passed when the poll caught a mid-animation frame (failed 1 in 15 on phone)

2026-11-07 [code] The 25 e2e specs that count drawn labels now wait for settled() first; all 422 tests in them pass that way, so none relied on a mid-animation frame

2026-11-08 [note] Deployed at 01:58 on Yusuf's "merge next to main and deploy": main fast-forwarded 381c171..65a9e38 (CI run 87 green); live bundle matched the local build, all 125 pages return 200; all 17 automata pages are live

2026-11-08 [plan] Wave 6, understanding Big-O (PLAN.md section 14): big-o-definition, loop-counting, doubling-experiment, amortized-analysis in Foundations; then the shared-code cleanup

2026-11-08 [decision] Wave 6 defaults taken at 04:13 with no answer (PLAN.md decisions 35 to 37): amortized analysis its own page; doubling experiments on step counts with a noise setting; the four pages in Foundations

2026-11-08 [code] Merged loop-counting (wave 6): 11 loop patterns lit cell by cell, the exact T(n) checked against the run and simplified to Big-O, Grow reads the doubling ratios; opens on the triangle

2026-11-08 [code] Merged big-o-definition (wave 6): f against c*g with c and n0 as handles, the smallest n0 for a c, O, Omega and Theta, the limit test; exact checks over the named range, hand-worked algebra for the menu pairs past it

2026-11-08 [code] Merged amortized-analysis (wave 6): dynamic array (x2, x1.5, +4) and binary counter by aggregate, accounting (coins, the moment the bank goes short) and potential; opens on 16 appends with coins; the dynamic array page links to it

2026-11-08 [code] mealy-moore property test: generate only machines the page loads; it failed about 1 run in 6 when a random 5-state Mealy machine needed a 13-state Moore machine and Load rightly refused it

2026-11-08 [code] Merged doubling-experiment (wave 6): six instrumented algorithms measured at n, 2n, 4n, ...; T(n), ratio and b beside a log-log plot with the fitted model and a checked prediction; seeded noise and fit options; wave 6 is done

2026-11-08 [plan] Shared-code cleanup: debt register in PLAN.md section 15 (10 items ranked by interest, risk and leverage against principal, and what to keep)

2026-11-08 [code] src/layouts/text.ts: one textWidth with measured factors (regular 0.58, bold 0.64, mono 0.6: the widest of the site font, DejaVu Sans and monospace in Chromium) and wrapText; layouts/graph.ts and bars.ts re-export it, same numbers

2026-11-08 [code] settled() in tests/e2e/helpers.ts also waits for playback to finish (no "Pause" button); it could return in the pause between two steps; full e2e 2167 passed, 5 skipped with it

2026-11-08 [code] One source for the zoom buttons' room (src/render/stage.ts, StageSize.strip); three phone copies counted the buttons twice (about 30 px of empty band) and are gone

2026-11-08 [code] halting-problem, chomsky-hierarchy, pumping-lemma and big-o-definition use textWidth and wrapText from src/layouts/text.ts instead of their own factors

2026-11-08 [note] Full e2e after the zoom and text-width cleanups: 2166 passed, 1 failed (factorial axe dark, one color-contrast node), 5 skipped; the failing test then passed 32 of 32 alone; logged as register item 11

2026-11-08 [code] pickLayout and panelPlace moved to src/layouts/arrange.ts (panelPlace's default drop is now ZOOM_DROP) and placeStrip to src/layouts/table-strip.ts; bestPlacement, pickBest and the per-page pickers in floyd-warshall, multitape-tm, pda, regex-to-nfa and chomsky-hierarchy stay apart, as they judge a picture with no stage on both typical stages or use other margins; scene hashes of all 950 curated examples at the three conformance stages unchanged

2026-11-08 [code] One definition of the typical stages (laptop 888x384, phone 360x536 with the strip) and a thumbnail stage in src/render/stage.ts; graph.ts and the conformance check use them; thumbnails pick the larger of no stage and the thumbnail stage (5 better, none worse)

2026-11-08 [note] Deployed at 08:26 on Yusuf's "merge next to main and deploy": main fast-forwarded 65a9e38..1d91418 (CI run 98 green): the four Big-O pages and the settled, zoom and text-width cleanups

2026-11-08 [note] Handover at Yusuf's request (about 08:45; context about 70%): HANDOFF.md rewritten and fact-checked; the next session starts at once

2026-11-08 [code] src/layouts/chart.ts: axes, rules, tick labels, segment clipping, powers of ten and fitSize shared by big-o-definition, doubling-experiment and amortized-analysis; sup moved to src/layouts/text.ts; 100,064 scenes hashed before and after, identical

2026-11-08 [code] matches() in src/viz/_automata/regex.ts remembers each subexpression's ends per start (register item 10); a 20-deep nested a* concatenation that ran for over a minute now passes at once

2026-11-08 [code] axeFindings() in tests/e2e/helpers.ts: all 65 specs with axe scans now list each failing element (rule, selector, HTML, axe's reason) instead of a count, so the intermittent factorial failure (register item 11) names its element next time

2026-11-08 [code] Shared code out of page folders (register item 9): avl kits to _bst, hashing to _hashing, list helpers to _lists, meld to _meld, prim/mst to _graph/mst.ts, Thompson construction, layout and random regexes to _automata; imports only

2026-11-08 [code] One acrossFits in src/viz/_automata/panels.ts for the finite automata and the PDA (pda/view.ts had a near copy); scenes of nine automata pages hashed before and after, identical

2026-11-08 [decision] Yusuf (about 10:50): no usage limit, implement every open handoff item, then deploy; five agents, then two more for graph label overlaps and small text

2026-11-08 [code] Merged: _paths overlap check on every graph page (KNOWN table of real overlaps), code-tab random scripts for pages whose input is not one value, plain-insert "All colliding keys" presets

2026-11-08 [code] Merged: pickBest and onStage in src/layouts/arrange.ts (floyd-warshall and multitape-tm use it), node-chain shares linked.ts's field geometry; scene hashes unchanged

2026-11-08 [code] Merged: drawTape rows, key and enter options, gridScene prefix and no empty headers, automata loadOp parse/describe (pda, mealy-moore); scene hashes unchanged

2026-11-08 [code] Merged: input box sized from the sample (33 pages wrapped buttons at 1366, now 9), "needs l, r and an amount", Master theorem lays out for the stage (smallest text 7.7/3.9 px to 11.4/9.0 px)

2026-11-08 [decision] The site moved to https://stepwise.hintwise.org/ (Yusuf, 13:00); stepwise.pisan.me 301-redirects there; SITE_URL, og tags, canonical test and docs updated

2026-11-08 [code] Merged: graph weights and edge letters slide along their edge off vertices, badges, pointers and each other (drawGraph); kruskal and prim dense examples on a circle; paths.test.ts KNOWN overlaps now empty; about 182k of 1.04M graph scenes moved a label

2026-11-08 [code] Merged: drawAutomaton label option (pda, mealy-moore), classify() reasons from the Chomsky page now in _grammar, parseRegex max option, parseAutomatonPair for product-construction

2026-11-08 [code] Merged: call trees grow right on a phone with badge text at least 10 (fibonacci-calls, recursion-dag, backtracking), n-queens solutions beside the board, suffix-tree and dp-knapsack sizes; smallestText() checks in each page's tests

2026-11-08 [note] Still small after the fixes: fib(8) and permutation trees about 7 px on a phone, suffix-tree 7.3 px on a phone (needs a trie layout change), regex-engines, nfa-to-dfa, graph-representations, bfs not yet measured-and-fixed

2026-11-08 [note] Deployed at 14:16 on Yusuf's "implement everything and then deploy": main 1d91418..18e1bb5 (CI run 112 green, full local e2e 2167 passed); live bundle matches, all 129 pages 200 at stepwise.hintwise.org, canonical links on the new address

2026-11-08 [code] Merged: larger smallest text on 33 pages (stage-aware layouts: turned graph and flow layouts, sideways suffix tree, tight DFA, fit-the-screen defaults on graph-representations and stack-array, label sizes 11-12 to 13-14); still short on a phone: nfa-to-dfa 6.8, regex-engines 7.1, max-flow 8.1, string matching pages 7.2

2026-11-08 [doc] README: hintwise.org DNS is at Cloudflare (CNAME, DNS only); a push to main publishes

2026-11-08 [plan] Yusuf: fix the remaining small-text pages too; four agents by layout family (automata, recursion and analysis, strings/DP/arrays, graphs/lists/trees)

2026-11-08 [plan] Wave 7 (PLAN.md section 16): 62 pages for the standard topics no page covered, Yusuf said "All"; catalog entries added (planned until built); ten agent families, four at a time

2026-11-08 [code] Merged: readable text on 11 automata and tape pages (tape numbers 14, state names 13-14, automaton tables 15, tight Thompson pictures on a stage); short on a phone: nfa-to-dfa 7.3, multitape-tm 8.8, dfa-to-regex 8.9; regex-to-nfa laptop 10.3

2026-11-08 [code] Merged: readable text on 16 string, DP, array, range and geometry pages (table fitCellW, align fitOn), 13 recursion and analysis pages (calls.ts boxH/padX/tagMin), 21 graph, list, grid and tree pages (turned layered layouts, chainCols, flow label fix); all meet 11/9 px

2026-11-08 [note] Daily deploy at 18:47 (late: CI on 8109abe finished green at 17:58 inside the 30-minute window, the watch read it a moment early, then a worker restart): main 18e1bb5..8109abe, live bundle matches, 129 pages 200

2026-11-08 [note] All eight wave 7 agents stopped at the 5-hour usage limit around 17:30 and were resumed at 18:50

2026-11-08 [code] Merged wave 7E: bloom-filter, count-min-sketch, hyperloglog, cuckoo-hashing, robin-hood-hashing, consistent-hashing (new _hashing/family.ts)

2026-11-08 [code] Merged wave 7B: cartesian-tree, scapegoat-tree, aa-tree, interval-tree, persistent-bst (no kit changes)

2026-11-08 [code] Merged wave 7H: dp-lis, dp-rod-cutting, dp-subset-sum, dp-matrix-chain, dp-palindrome, activity-selection, interval-partitioning, fractional-knapsack (new _intervals kit)

2026-11-08 [code] Merged wave 7A: interpolation-search, exponential-search, ternary-search, comb-sort, gnome-sort, introsort, timsort, bitonic-sort (_sorting/search.ts, arrayView overlay, barTop)

2026-11-08 [code] Merged wave 7F: z-algorithm, aho-corasick, manacher, burrows-wheeler, lz-compression (align indexY, _strings/overlay.ts)

2026-11-08 [note] Gap found by 7H: a curated example whose op is refused (input over a limit) passes conformance silently; worth a check

2026-11-08 [decision] No conformance check for refused ops in curated examples: refusals are only narration, a text heuristic flagged 34 intended cases and 0 real ones; a real check needs a refused flag on Step that every page sets

2026-11-08 [code] Merged wave 7I: euclid, mod-pow, sieve, rsa, karatsuba, fft, fisher-yates, reservoir-sampling (new _numbers/draw.ts)

2026-11-08 [code] Merged wave 7J: cfg-to-cnf, ll1-parsing, lr0-parsing, lba, rice-theorem (no kit changes)

2026-11-08 [code] Merged wave 7G: euler-path, graph-coloring, bidirectional-search, boruvka, johnson, lca, pagerank (no kit changes)

2026-11-08 [code] Merged wave 7C: kd-tree, quadtree, closest-pair, segment-intersection (CLRS any-intersection default, Bentley-Ottmann setting), delaunay with Voronoi toggle (new _spatial kit)

2026-11-08 [code] Merged wave 7D: d-ary-heap, min-max-heap, pairing-heap, rope, merkle-tree (heap.ts drawHeapTree parent option); wave 7 complete, 62 pages

2026-11-08 [code] Test fixes after wave 7: catalog thumbnails count the Trees family's live pages (was a fixed 10); regex-to-nfa compares positions to 0.1 unit; closest-pair checks O(n log n) comparisons, not "below n(n-1)/2" (false at n=4: 7 vs 6)

2026-11-08 [decision] Default taken (asked 21:25, no answer by 21:40): review wave 7 before it goes live; four reviewers (16, 16, 18 and 12 pages) check correctness, narration vs drawing, voice, code and practice; segment-intersection keeps the CLRS default (asked 20:47)

2026-11-09 [code] Wave 7 review merged for 50 pages: sorting/DP/greedy (9 fixed), strings/numbers/computation (10 fixed), hashing/trees/heaps (10 fixed): wrong practice answers, false claims in concept pages and narration, grammar; each bug has a regression test

2026-11-09 [code] Wave 7 review merged for graphs and geometry (8 of 12 fixed: odd-cycle colouring bound, pagerank iteration-limit message and float ties, practice questions with two right answers on kd-tree and delaunay, Bentley-Ottmann narration); review complete: 37 of 62 pages fixed

2026-11-09 [code] doubling-experiment e2e polls the smallest row height (it measured once and failed about 1 run in 12 mid-animation); 30 of 30 repeats pass. Full suite on eedaa19: 4373 unit passed, e2e 3228 passed, 1 failed (this one)

2026-11-09 [code] Merged the review polish items: manacher/z wording, cfg-to-cnf names dropped A -> A, lba cap message from the configuration count, johnson real minus signs, mod-pow tiny exponents, interpolation ties, cuckoo prefixes, independent merkle reference, two concept-page edits

2026-11-09 [decision] Yusuf: the concept pages are fine (closes the open voice-read item); go ahead with the four remaining small-text pages, the visual rough edges, and a by-eye check of the wave 7 thumbnails and pages

2026-11-09 [code] Merged: the last four pages reach 11/9 px (regex-to-nfa expression and tape side by side on wide stages, multitape-tm tighter rules on a phone, dfa-to-regex closer layers, nfa-to-dfa a 6-row table window on a phone); every page now meets the text-size target

2026-11-09 [code] Merged: persistent-bst stacks copies of a key like cards (older copies faded behind), johnson roomier with curved q arcs, aho-corasick labels move off curves with halos, rotate-scale-3d labels clear of arrowheads, dp-change arc label, fisher-yates count halos, product-construction pair names; six wave 7 thumbnails changed after a by-eye check of all 62; partial: johnson dense centre, product-construction "dead" touches its ring

2026-11-09 [code] Merged: 27 wave 7 pages open on a curated example (was an empty picture; fisher-yates kept its 1..6 start); timsort starts at full size and zooms out once at the first merge (ArrayExtra.auxRoom); e2e specs that needed an empty start load emptyStart(id)

2026-11-09 [code] Merged: 24 older pages open on a curated example (B-tree, B+ tree, 2-4, BST, AVL, red-black, splay, treap, binary tree, the five heaps, tries, Huffman, Master theorem, the recursion pages, Floyd cycle); stack/queue/list pages keep their empty start

2026-11-09 [code] regex-to-nfa e2e: q2 must stay within half a unit (rounding to a tenth still failed on a 0.1-unit layout difference after the wide-stage change). Final full run on 2d02225: 4382 unit, e2e 3227 passed + this test, now 54 of 54 on repeat

2026-11-09 [plan] Yusuf (about 10:30): wave 8 (12 pages: two-pointers, sliding-window, monotonic-stack, monotonic-queue, string-hashing, push-relabel, karger-min-cut, strassen, myhill-nerode, regex-derivatives, post-correspondence, busy-beaver), and in parallel a review of the 129 older pages, memory-model phone overflow, and the 9 pages with wrapping buttons; PLAN.md section 17

2026-11-09 [note] Yusuf: give every time in Lisbon time until further notice (UTC+0 in November). Routines keep their schedules: the daily deploy at 17:27 Berlin is 16:27 Lisbon

2026-11-09 [code] Merged: concept-page tables scroll in their own box and the preset select may shrink, so no page scrolls sideways on a phone (70 page loads did, at 360 and 390 wide); rare buttons of 9 pages under More operations

2026-11-09 [code] Merged the review of the older pages: strings, graphs and flow (26 fixed), structures (20 fixed), sorting, recursion, DP and foundations (23 fixed). Mostly "1 keys" grammar, ambiguous practice answers, false claims in explain.md and example notes

2026-11-09 [code] Merged wave 8B: push-relabel (FIFO, highest label, relabel-to-front), karger-min-cut (trials and histogram), strassen (up to 8x8, padding, M or CLRS names)

2026-11-09 [code] robin-hood-hashing test: the reference now deletes by backward shift on linear probing too; reinserting the run could place keys elsewhere, so the property test failed at random

2026-11-09 [code] Merged the review of the older ranges, geometry, hard problems and automata pages (20 fixed): sparse-table update cost, polygon star winding, TSP narration off the triangle inequality, tie-free practice for TSP, Steiner, DFA minimization and Mealy-Moore

2026-11-09 [code] Merged wave 8A (two-pointers, sliding-window, monotonic-stack, monotonic-queue, string-hashing; new kit src/viz/_techniques) and wave 8C (myhill-nerode, regex-derivatives, post-correspondence, busy-beaver). All 12 wave 8 pages are on next

2026-11-09 [code] translate in src/layouts/arrange now moves an arrow's via point; consistent-hashing's ring walk and lr0-parsing's curved moves were bent by up to 73 units (the only two pages affected)

2026-11-09 [decision] No answer by 15:00, so the defaults: two agents do the reviewers' taste items (balanced practice answers on 9 pages; 15 small wording and drawing fixes), and each sorting page says how it counts swaps instead of changing the counts

2026-11-09 [note] Deployed 16:30 Lisbon on Yusuf's "deploy" (the scheduled push was blocked by the auto-mode check): main 8109abe..4c1fc1c, waves 7 and 8 and the review fixes. Live bundle matches the local build; all 203 pages return 200

2026-11-10 [code] Merged the review follow-ups: practice answers spread out on 9 pages (a-star asks how many cells A* expands; two-sat formulas have no tautologies or repeats, presets too), and 15 small fixes on 25 pages (sorted-array missing-key example, CircularDeque, k = ?, tsp weights clear of arrowheads, each sorting page says how it counts swaps)

2026-11-10 [decision] Yusuf: optional sign-in (Google or magic link) to save examples on the server, sync preferences and hear about new pages. Supabase; never required, no tracking. PLAN.md section 18; BRIEFING updated (accounts no longer a non-goal)

2026-11-10 [note] Deployed 12:20 Lisbon on Yusuf's "deploy": main 4c1fc1c..99303a0 (the review follow-ups). Live bundle matches the local build; all 203 pages return 200

2026-11-10 [plan] Yusuf accepted the usability ideas except follow-along mode: pen and pointer in Present mode, picture export, shortcuts overlay, practice worksheets, progress, pick up where you left off, offline app, lesson lists. PLAN.md section 19

2026-11-10 [decision] Accounts use the shared HintWise Supabase project (auth.hintwise.org, US East, paid), schema app_stepwise only; shared links via a security-definer function, not an anon policy. Plabs applies the SQL with Yusuf's yes; the URL and anon key go into netlify.toml after that

2026-11-10 [note] Defaults taken at 12:50: PostgreSQL 16 installed in this cloud container only (throwaway server on localhost:54329, data in /tmp/swpg) to test the accounts SQL against a stand-in auth schema; new-page notices in-app first, email later

2026-11-10 [decision] Yusuf: use his paid Resend account for magic links (no email-limit warning in the dialog) and later for new-page emails. Asked Plabs to raise Supabase's auth email rate limit if that is what caps it at about 30 an hour

2026-11-10 [code] Merged pen and pointer in Present mode (P, L, U, C keys; ink never saved), Save picture (stand-alone SVG, 2x PNG, next to Compare and Present), and one shortcuts table behind a "?" list

2026-11-10 [code] Merged printable practice worksheets (5 or 10 of the assignment set, answer key on its own page), progress kept in the browser (lessons, checks, practice; merge function ready for account sync), and recent pages on the home page

2026-11-10 [code] Merged accounts slice 1: optional sign-in (Google or magic link, PKCE) and examples saved in the account (rename, delete, share by #saved= link), schema app_stepwise with RLS; off until the two VITE_ values are set; Supabase client in its own on-demand chunk (main JS +5 kB gzip)

2026-11-10 [decision] Default taken at 16:41 (no answer): the offline app precaches only the app shell and the pages a reader opens, plus a "Make every page available offline" button for the rest (about 2.9 MB compressed); nothing automatic under Save-Data. Precaching everything for every visitor would cost each first visit 8.6 MB

2026-11-10 [code] Accounts on for production builds: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (public) in netlify.toml, after Plabs applied app_stepwise (16:38 to 16:44, check-schema and check-google passed). Live API checked: shared_example answers anon, the table refuses anon. Goes live with the next deploy

2026-11-10 [code] Merged the offline app: installable (manifest, icons), hand-written service worker; install keeps the app shell (about 0.11 MB), pages are kept as opened, "Make every page available offline" saves the rest (about 2.9 MB); kill switch scripts/sw-kill.js. CLAUDE.md lists src/account, src/pwa, src/progress

2026-11-10 [code] Thompson layout: the arrow from a mid-row accept state to the next row is checked as drawn and rerouted only when it runs into a state (a CI property test found one, old since 8 Nov); scenes of regex-to-nfa and regex-engines unchanged otherwise

2026-11-10 [plan] Yusuf: finish lesson lists and accounts slice 2, then deploy. Two agents: slice 2 (preferences and progress sync, "new since your last visit" from src/releases.ts, opt-in email flag, delete my StepWise data; migration 0002) and lesson lists (migration 0003). Asked Plabs how app email should be sent

2026-11-10 [decision] Magic links move to the platform's sign-in-link service (live 18:15): POST /functions/v1/sign-in-link, verifyOtp on ?token_hash=, works in any browser. Cloudflare Turnstile is the one third-party script, loaded only when the service asks for a check (CLAUDE.md conventions updated)

2026-11-10 [code] Merged lesson lists: lists of saved examples from any pages (My lesson lists at /#lists), played in order with a list bar and < > keys, Present mode included; shared lists play signed out (/#list=<id>); migration 0003 (owner-only RLS, shared_lesson_list, reorder_lesson_list)

2026-11-10 [code] Merged accounts slice 2: preferences and progress follow the account (merged per key, compare-and-swap writes), "New since your last visit" from src/releases.ts and dist/releases.json, the email opt-in, Delete my StepWise data (delete_my_data), magic links through the sign-in-link service (Turnstile only on a check); migration 0002

2026-11-10 [note] Plabs applied 0002 and 0003 to app_stepwise (admin run 45; check-schema run 46 passed); the opt-in email sender is approved but waits for self-service account deletion. A test magic link went to Yusuf at 21:16 Lisbon

2026-11-10 [note] Deployed 21:40 Lisbon on Yusuf's "finish lesson lists and slice 2, then deploy": main 99303a0..2905721 (sign-in, saved and shared examples, lesson lists, sync, new since your last visit, Present tools, Save picture, shortcuts, worksheets, progress, recent pages, offline app). Live bundle matches; all 203 pages 200; no account requests on an ordinary visit

2026-11-10 [code] Sign-in dialog: the Google button follows Google's branding guidelines (Google's own G, light and dark values, 40 px pill), the email button in the same shape; asked by Yusuf through Plabs

2026-11-10 [code] Every page carries the HintWise footer (scripts/site-footer.html, the owner's markup byte for byte, after our own footer; hidden in embeds and Present mode); asked by Yusuf through Plabs

2026-11-11 [note] Deployed 00:04 Lisbon on "deploy when ready": main 2905721..b418072 (Google button branding, HintWise footer). Bundle matches; 204 addresses 200 with the footer once; no account requests

2026-11-11 [note] The platform email hook is on (Yusuf): magic links come only from the sign-in-link service, which StepWise uses since 2905721; no code change

2026-11-11 [note] First live magic-link sign-in worked (Yusuf, with the platform email hook on): sign-in-link service, email, verifyOtp on return

2026-11-11 [code] The manifest is served as application/manifest+json (netlify.toml); PLAN.md 18 owner actions marked done

2026-11-11 [note] Leftover branches checked: all 19 on origin are safe to delete (9 merged; 10 WIP snapshots whose work landed later). The session gets 403 on deletes, so Yusuf deletes them (HANDOFF.md)

2026-11-11 [note] Final deploy 10:32 Lisbon on Yusuf's word: main b418072..70155fe (manifest type). Live check passed: 204 addresses 200, manifest application/manifest+json

2026-11-11 [decision] The session relay ends (Yusuf): StepWise routines deleted, session archived; main moves only on "deploy"; HANDOFF.md is the closing handoff

2026-11-13 [code] dist/notify-feed.json (src/notify-feed.ts, built with releases.json) for the platform app-notify daily email, asked by Plabs; "Email me when StepWise adds new pages (at most once a day)" wording; goes live with the next deploy

2026-11-13 [plan] PLAN.md section 20: wave 9, AI and LLMs (29 pages in three tiers, a self-attention slice first), surveyed courses and tools; waiting for Yusuf's approval

2026-11-13 [decision] Yusuf: "Yes to all" to PLAN.md 20.9: tiers 1-2 after the slice, fourth pathway "AI and LLMs", toy weights, SLP3 and papers; rnn-lstm, mcts, lora, ring-allreduce added to tier 3

2026-11-13 [code] Wave 9A slice: ai pathway and six families (33 planned pages), shade on rect (heat cells), _lm (numbers, toy vocabulary), _matrix panels, practice number tolerance, self-attention page

2026-11-13 [note] Deployed 19:47 UTC on Yusuf's "Push next deploy": main 70155fe..2228ae7 (notify-feed.json, the notify toggle wording). Bundle matches; 204 addresses 200 with the footer once; feed 200 application/json, no redirect; no account requests. Plabs told

2026-11-13 [plan] Wave 9B started: five agents for the other 11 tier-1 AI pages (PLAN.md 20.12); Yusuf approved the self-attention slice and is trying it locally

2026-11-13 [note] Plabs: StepWise is registered and on for app-notify. The first run (14 Nov 15:17 UTC) records the 3 releases as seen; after that a new id in notify-feed.json is emailed the next day to readers with notify_new_pages on. Adding a release now sends an email

2026-11-13 [decision] Yusuf (/loop): when tier 1 is finished, build tier 2 (9C) and then tier 3 (9D), without waiting for another go; deploys still only on "deploy"

2026-11-13 [code] Merged wave 9B kv-cache: prefill and generate with the hand-made head, cache on or off, sliding window, work and memory counters; outputs equal with and without the cache (tested)

2026-11-13 [code] Merged wave 9B backpropagation (expression DAG, topological order, chain rule per edge, the overwrite and forgot-zero bugs) and gradient-descent (plain, momentum, Adam on 1D and 2D losses)

2026-11-13 [code] Merged wave 9B bpe-tokenizer (train, merge, encode; end-of-word marker, tie-break, characters or bytes) and wordpiece (greedy longest match over a trie, the count(ab)/(count(a)count(b)) score); same operations, so compare mode works

2026-11-13 [code] Merged wave 9B embeddings (2D words, cosine or dot, top-k with a heap, analogies), multi-head-attention (4, 2 or 1 heads; MHA, GQA, MQA with KV-cache readouts) and positional-encoding (sinusoidal, RoPE dials, ALiBi)

2026-11-13 [code] Merged wave 9B ngram-lm (bigrams and trigrams over the toy corpus, smoothing, generate, perplexity), sampling (temperature, greedy, top-k, top-p, min-p, the draw by u) and beam-search (width, length normalization, end-of-sequence handling; greedy misses the best sentence). Tier 1 complete: 12 pages

2026-11-13 [note] Tier 1 green on the merged tree: lint, check, unit 260 files 5212 tests, e2e 243 passed

2026-11-13 [decision] transformer-block uses hand-made weights (question 3 unanswered for 15 minutes; the recommendation stands). Wave 9C started: four agents for the 11 tier-2 pages (PLAN.md 20.13)

2026-11-13 [doc] Merged the tier-1 fact check: SLP3 2026 drafts no longer end words with "_" (credited to Sennrich et al. 2016), BERT word limit 200 (Hugging Face 100), heap, n-gram, beam and gradient-descent wording fixed to match the models; outside facts confirmed against sources

2026-11-13 [code] Merged wave 9C transformer-block (hand-made weights; pre- or post-norm, LayerNorm or RMSNorm, ReLU, GELU or SwiGLU; residual stream, next-word guess, parameter count) and moe-routing (top-k router, capacity and drops, Switch load-balance loss, token or expert choice)

2026-11-14 [code] Merged wave 9C paged-attention (block tables, free list, reference counts, copy-on-write on fork), continuous-batching (static against iteration-level scheduling, Gantt chart, waiting and idle readouts) and quantization (int8 or int4, absmax or zero-point, per tensor, row or block; the outlier story)

2026-11-14 [code] Merged wave 9C k-means (Lloyd, random or k-means++ seeding, empty clusters, WCSS), bm25 (inverted index, Robertson or Lucene IDF, k1 and b, top 3 by a heap) and hnsw (skip-list levels, greedy descent, ef list, recall against brute force)

2026-11-14 [code] Merged wave 9C unigram-tokenizer (Viterbi lattice, sampled splits, pruning), speculative-decoding (bigram draft, trigram target, min(1, p/q) acceptance) and constrained-decoding (regex to DFA, token index, masked logits). Tier 2 complete: 11 pages

2026-11-14 [code] Stage tween clamps t at 0: a frame timestamp can precede the tween start, so the first frame eased backwards and a bar growing from width 0 got a negative width (browser error on /sampling/)

2026-11-14 [note] Tier 2 green on the merged tree: lint, check, unit 271 files 5446 tests, e2e 451 passed. Wave 9D (tier 3, 10 pages) started with five agents, and a fact check of tier 2 (PLAN.md 20.14)

2026-11-14 [doc] Merged the tier-2 fact check: all listed outside facts confirmed; overclaims scoped (SentencePiece types, BPE-dropout, speculative sampling keeps the distribution, constrained stuck case, MoE drops are GShard/Switch, k-means WCSS), one wrong narration fixed (transformer-block post-norm)

2026-11-14 [code] Merged wave 9D rnn-lstm (one hand-made memory unit; plain RNN, LSTM with or without the forget gate; the pull of word 1 as a product of factors) and mcts (UCB1 selection, expansion, rollout, backpropagation on a 12-sentence tree)

2026-11-14 [code] Merged wave 9D ivf-index (k-means lists, Voronoi cells, nprobe, the neighbour missed in an unprobed list) and product-quantization (pieces, codebooks, codes, the ADC table, bits per vector)

2026-11-14 [code] Merged wave 9D prefix-cache (radix tree of cached prefixes, reference counts, LRU eviction of leaves) and flash-attention (tiles, online softmax m and l, equal to plain attention; 2022 and FlashAttention-2 loop orders; memory traffic counters, which at d = 2 do not always favour tiling, explained on the page)

2026-11-14 [code] Merged wave 9D word2vec (skip-gram with negative sampling in 2D, separate w and c vectors) and policy-optimization (REINFORCE, PPO clip with a critic, GRPO group advantages, DPO preference pairs; gradient-checked)

2026-11-14 [code] Merged wave 9D lora (frozen W plus (alpha/r)BA, Adam training toward a target, the rank floor, merge into W) and ring-allreduce (reduce-scatter and all-gather on 2 to 5 workers, 2(N-1)/N vectors sent per worker). Tier 3 complete: all 33 AI pages on next

2026-11-14 [doc] Merged the tier-3 fact check: 18 fixes on 7 pages (word2vec subsampling is the paper's formula, LoRA rank study on two tasks, ring bound assumes no compression, rnn-lstm 0.953^7, mcts budget-30 story, policy-optimization "still"); outside facts confirmed

2026-11-14 [note] AI and LLMs build done: 33 pages on next (tiers 1-3 and three fact checks); final tree green (unit 281 files 5653 tests, e2e 641). Loop stopped; deploy waits for Yusuf. Shared-code suggestions listed in PLAN.md 20.15

2026-11-14 [code] Release 2026-11-14-ai-and-llms ("33 new pages", the AI and LLMs pathway) added on Yusuf's "deploy"; it is emailed to opted-in readers at the next app-notify run (15:17 UTC) after it goes live

2026-11-14 [code] transformer-block test: LayerNorm and RMSNorm outputs have mean square q/(q+eps), not 1, for a nearly constant input; the property test asserted 1 and failed on CI (run 211, counterexample (0,0,0.1,0,...)). Fixed the test, not the page

2026-11-14 [code] CI: a concurrency group per ref with cancel-in-progress, so a newer push to next or main cancels the older run (two runs had been testing commits a minute apart); asked by Yusuf

2026-11-14 [code] account-sync e2e derives the latest release and the "new since" counts from src/releases.ts instead of hard-coding them; the new release broke 10 of its tests in CI run 214, so main did not move

2026-11-14 [note] Deployed 09:49 UTC on Yusuf's "deploy": main 2228ae7..9ca8d71 (the AI and LLMs pathway, 33 pages; release 2026-11-14-ai-and-llms; CI concurrency). CI 215 green. Bundle matches; 237 addresses 200 with the footer once; 33 new pages draw; feed live with the release first; no account requests

2026-11-14 [plan] PLAN.md section 21: wave 10, a Coding interviews pathway (30 pattern pages, naive against pattern, a pattern map) and Concurrency (9 pages, a visible scheduler), 39 pages, slices first; LeetCode refused automated reads, survey from search results; waiting for Yusuf's approval

2026-11-14 [code] HintWise footer updated to the current platform markup (footerHtml("stepwise"), 2234 bytes, sha256 487cb295...): adds the HintWise mark (svg class="mark"), missed since 11 Nov; sent by Plabs, Yusuf agreed there. On next; live on Yusuf's "deploy"

2026-11-14 [decision] Yusuf: "1-5 yes. 6 all looks good. Implement all and then merge and deploy": all 39 wave-10 pages, no slice review, one deploy at the end (PLAN.md 21.10, 21.11). Catalog: the interviews pathway, ten families, Techniques listed there too

2026-11-14 [code] Merged wave 10 round 1: src/viz/_patterns (approach setting, Work counters, PATTERNS, spotItKind) and prefix-sum-hashmap (count or longest subarray with sum k; every pair of ends against running sums and a map)

2026-11-14 [code] Merged wave 10 round 1: src/viz/_threads (program parser, step machine with OSTEP semantics, interleavings and exact outcome counts, wait-for graph), src/layouts/lanes.ts and race-condition (step threads, run a schedule, every interleaving)

2026-11-14 [code] Merged wave 10 kadane (extend or restart, empty-subarray setting), frequency-counting (letter-count signatures against sorting; first unique letter) and difference-array (+x at l, -x at r+1, one running sum); pages show honestly where the pattern loses on small inputs

2026-11-14 [code] Merged wave 10 fast-slow-pointers (middle, k-th from the end, palindrome in place), merge-sorted-lists (dummy head; k lists in pairs or one at a time) and reverse-k-group (in place by moving pointers; short last group as a setting)

2026-11-14 [code] Merged wave 10 dutch-flag (three pointers against count and rewrite), cyclic-sort (each swap places one value; then the missing and the duplicate) and matrix-traversal (spiral by four bounds; quarter turn in place by rings or transpose and reverse)

2026-11-14 [code] Merged wave 10 top-k (heap of size k, sort, quickselect), k-way-merge (heap of heads, pairs, sort) and two-heaps-median (two heaps against a sorted list; even-count median the mean by default, the CLRS lower median as a setting)

2026-11-14 [code] Merged wave 10 merge-intervals (merge, insert, intersect), sweep-line (most open at once, the skyline with a lazy max-heap) and xor-tricks (single, missing, two singles, swap)

2026-11-14 [code] Merged wave 10 mutex (where the lock goes; contention readouts), semaphore (a room of k, ordering, ping-pong turns), producer-consumer (while against if under Mesa; semaphores) and deadlock (opposite lock orders, the wait-for graph cycle by DFS, one global order)

2026-11-14 [doc] Merged the wave-10 concurrency fact check: 14 fixes on mutex, semaphore, producer-consumer and deadlock (counts and Big-O rows matched to the models, Downey credited only for the multiplex and signaling, the deadlock condition stated exactly); all stated interleaving counts verified

2026-11-14 [code] Merged wave 10 dp-tree (take or skip per node, post-order, against every allowed subset) and dp-bitmask (assigning n tasks over subset masks, against every order)

2026-11-14 [doc] Merged the wave-10 interview fact check (16 pages): wrong claims fixed (smallest missing positive is in 1 to n+1, k-way best case O(n + k log k), fast-slow pointers do not save reads, Python 3.14 heapq has max-heap functions), LeetCode-like problem statements rewritten in our own words, large-n figures marked as one seeded run

2026-11-14 [code] Merged wave 10 rate-limiter (fixed window as the naive one, sliding log, sliding window counter, token bucket on the same request times) and lfu-cache (frequency lists with minFreq against scanning every key)

2026-11-14 [code] Merged wave 10 dp-grid-paths (count or cheapest path; bottom-up or memo), dp-state-machine (buy and sell with a cooldown or a fee) and dp-interval (take tiles scored by neighbours, merge piles), each against plain recursion with call counts

2026-11-14 [code] Merged wave 10 min-stack (a stack of minimums against scanning), two-stack-queue (move on empty, amortized 3 per operation) and randomized-set (array plus index map, remove by swapping with the last)

2026-11-14 [code] Merged wave 10 binary-search-answer (shipping capacity, largest minimum gap), state-space-bfs (a lock with forbidden codes, word ladders; against no visited set) and combination-sum (with or without reuse, duplicates skipped, pruning)

2026-11-14 [code] Merged wave 10 pattern-map: 11 families, 51 patterns, 89 cues of our own; follow a cue, show a family, read a problem for cues (with look-alikes ruled out); pages not live yet drawn unlinked

2026-11-14 [doc] Merged the wave-10 round-3 fact check (13 pages): placeholder notes on combination-sum replaced, the sliding window counter can admit 2L (rate-limiter), about 20 LeetCode-like statements rewritten. Conformance now refuses NOTE/TBD/FIXME/XXX and notes shorter than 40 characters. randomized-set retitled "Randomized set (random pick in O(1))" (the old title echoed a LeetCode problem)

2026-11-14 [code] Merged wave 10 dining-philosophers (3 or 4 philosophers; reversed-last and waiter fixes), readers-writers (one lock, readers first, a turnstile), barrier (one-shot, reusable, a car problem of our own) and compare-and-swap (retries, ABA); _threads3 groups machine steps into rows. All 39 wave-10 pages built; pattern-map links the four

2026-11-14 [doc] Merged the last wave-10 fact check (dining-philosophers history per EWD1000, barrier narration and practice explanations, pattern-map cost lines matched to every page, cues and a problem reworded away from LeetCode)

2026-11-14 [code] Release 2026-11-14-coding-interviews ("39 new pages", pattern-map first; the note also names the AI and LLMs pathway, which the email seeding absorbed), pushed to next on Yusuf's "go ahead". Full checks on next green before it: unit 324 files 6510 tests, e2e 1031 passed

2026-11-14 [note] Deployed 22:08 UTC on Yusuf's "deploy when done" and "go ahead": main 9ca8d71..fb02fc9 (Coding interviews pathway, 39 pages; release 2026-11-14-coding-interviews; footer with the HintWise mark). CI 239 green. Bundle matches; 276 addresses 200 with the footer and mark once; 39 pages draw; feed live with the release first; no account requests. Plabs told

2026-11-15 [code] Site footer: "Created by Yusuf Pisan (link to pisanorg.github.io/yusuf), inspired by the visualizations of David Galles and Yves Lucet", asked by Yusuf; on next, live with the next deploy

2026-11-15 [doc] HANDOFF.md rewritten as the closing handoff of this session, with a to-do list (shared-code suggestions, two page fixes, CI time); PR to main, merged by fast-forward once CI passes, on Yusuf's "create pr, merge"

2026-11-15 [note] Deployed 08:18 UTC on Yusuf's "create pr, merge": main fb02fc9..17bd730 by fast-forward, which merged PR #2 (footer credit, closing handoff). CI 243 green. Bundle index-Dwyn5AT1.js matches; 276 addresses 200 with the footer and mark once; the footer reads "Created by Yusuf Pisan" with the link; no account requests. Session ready to archive

2026-11-15 [decision] Learning paths: 5 curated routes (data structures, algorithms, interviews, LLMs, theory of computation), 15 to 20 pages each; recommended answers taken after 15 min without a reply, open to reversal

2026-11-15 [code] Learning paths (src/paths): /path/<id>/ pages (prerendered, in sitemap and offline list), cards on the home page, a step bar on pages opened with #path=<id>; step done = page finished

2026-11-15 [decision] Yusuf: add a curious-beginner tour as a sixth path; practice scores do not count toward a step; path copy reviewed and accepted

2026-11-15 [code] Path "A tour for the curious" (/path/tour/, 10 steps, first on the home page); paths may be 8 to 25 steps; each card's progress bar is named after its path; cards three a row

2026-11-15 [note] Deployed 12:44 UTC on Yusuf's "deploy": main 17bd730..db951f3 (six learning paths). Live bundle matches the local build; 282 addresses 200 with footer and mark once; 6 paths draw; no account requests
2026-11-17 [code] First-party, cookieless analytics (owner): index.html loads public/hw-events.js (HintWise app-events, app stepwise); track() for op_run, example_load, play, practice_answer, check_answer; account privacy text updated
2026-11-17 [decision] Owner chose first-party analytics through the platform, replacing the "no analytics" non-goal (CLAUDE.md, BRIEFING.md)
2026-11-17 [code] Emailed sign-in links wait for a "Finish signing in" click when nobody is signed in (account.finishLink and a dialog): mail scanners such as Safe Links were spending the single-use links on page load

2026-11-17 [note] Deployed 11:16 UTC on Yusuf's "deploy" (CI 44053604530 green): main db951f3..732e4bf (first-party analytics, Finish signing in dialog). Live bundle matches the local build; 282 addresses 200 with footer and mark once; hw-events.js identical; token link shows the dialog with no verify call; an ordinary visit sends only app-events beacons (pageview, engaged)

2026-11-17 [code] public/hw-events.js updated to the platform version that masks id-like path segments and quoted text in error messages (owner: analytics for every app, no deploy); live with the next deploy

2026-11-17 [code] Credits under each page take that page's column (app.css --col-*; on path pages they sat at the far left, owner report); path pages get a 16px side margin on phones; CI skips pushes that only change root *.md notes or docs/

2026-11-17 [note] Deployed 18:19 UTC on Yusuf's "deploy" (CI 44127973561 green): main 732e4bf..d83c070 (credits aligned with each page's column, path pages get a phone margin, analytics script with masking and data-mask). Live bundle matches the local build; 282 addresses 200 with footer and mark once; credits line up on a path, the catalog, #lists and a visualization; no account requests

2026-12-03 [code] public/hw-events.js updated to the platform copy of claude-built-apps #47 (sha256 60a5d0f1, pinned in src/analytics.test.ts): the path is made canonical before masking (runs of "/" collapsed, unreserved escapes decoded, an encoded slash cuts the rest to :id); no UI change. Branch fix/stepwise-analytics-mask, not deployed.

2026-12-07 [code] Search indexing fix (Search Console "Crawled - currently not indexed"; owner's "stepwise fix yes"): each page now has its own meta description (setMeta's one-line pattern missed index.html's three-line tag, so all 282 pages said the same; it now matches any whitespace and fails the build on a missing tag); each page's HTML carries its concept page as static HTML inside #app, rendered by the Learn tab's own code (src/ui/explain.ts), hidden while scripting is on and emptied by src/main.ts before mounting; the home and path pages link every page they list; sitemap lastmod from git history; tests/e2e/prerender.spec.ts. Footer copy unchanged: the platform's scripts/site-footer.mjs still says studio.hintwise.org. Branch fix/stepwise-indexing, not deployed

2026-12-07 [code] Search indexing fix, round 2 (review R-SI.1): the static copy is hidden on a class an inline head script sets (`.js .prerendered`), not `@media (scripting: enabled)`, which older browsers drop (the copy flashed) and extension blockers keep true (the page was blank); the inline script takes the class back if the app's script fails before mounting, and the site sends no CSP (a test asks for the script's hash if one is added). Sitemap lastmod is the later of a page's own sources and the files that shape every page (index.html, scripts/prerender.mjs, the footer, src/prerender/, src/site.ts, src/ui/explain.ts and lessons.ts; tests left out), the home page the newest of all; a shallow clone or no history writes no lastmod, never the build time (Netlify is said to clone full history, blobless; unconfirmed). Raw HTML in a concept page shows as text in the Learn tab, its checks and the copy, and the three pages that wrote `</s>` bare now use code marks (conformance test). Every visualization's copy links "All visualizations"; the home page has a canonical; the catalog intro and the licence line live once in src/site.ts. Branch fix/stepwise-indexing, not deployed.

2026-12-07 [note] Deployed 22:06 UTC on Yusuf's "7dec18:46 yes all" (CI 47877516570 green): main 3acc074..449b42f (#6: each page its own description, its explanation as static HTML, plain links, sitemap lastmod). Live check: 282 addresses 200 with one footer and one mark, 282 distinct descriptions, lastmod on all 282.

2026-12-10 [code] Email sign-in sends a 6-digit code (owner, 22 November 2026: the same approach in every HintWise app; PManager's directed work of 3 December): the dialog asks sign-in-link with `withCode: true`, shows a labelled code box (checked by sign-in-link, then verifyOtp on the answered token hash, as the platform template does), "Send a new code", "Use a different email address" and the email's way back "Type a code I asked for in this browser"; a lost connection says so (never "expired") and keeps a right code's token for the next try; the link in the email still works. The link's email_hint is no longer shown or trusted: a link that comes back while someone is signed in always asks ("Use this sign-in link?"). The home page drops "The rest are on the way." once every planned page is ready (275 of 275). Branch fix/stepwise-sign-in-code, not deployed

2026-12-12 [code] The footer's "More apps" link points to https://hintwise.org/ (was studio.hintwise.org): scripts/site-footer.html is footerHtml("stepwise") again (2220 bytes) and src/site-footer.test.ts pins its new sha256. On a branch off next; production main moves only on "deploy".
2026-12-17 [decision] The sign-in dialog's privacy paragraph names what email sign-in keeps in this browser (a random browser id, hintwise.browserId, and the time a code was last asked for, hintwise.signInCodeAt) and what removes them: signing in removes the time, the id stays until the site's data is cleared. The owner's item (14 December, decision 3, "14dec06:46 yes all") said signing out removes both, but the code removes neither on sign-out, so the page says what is true; copy only, tests/e2e/accounts.spec.ts pins it (TR-stepwise-1)

2026-12-31 [code] Each account call goes out only with the session of the person the page shows (src/account/person-client.ts; connectAs(id)): in a browser where another tab had signed somebody else in, a save, a list change, the sync or "Delete my StepWise data" landed in their account. A refused call says it was not sent; the delete question names the account; long notices stay up longer. Shared examples and lists are read with nobody's token. Branch fix/stepwise-session-pin, not deployed.
2027-01-01 [decision] Owner ("1jan06:47 yes all"): a browser's settings and progress no longer join the next person's account. Each person who signs in has a copy of their own in the browser (src/ui/own-copy.ts); what was done before anyone signed in joins the first account, as before, and after a sign-out the last person's copy stays on show and takes what is done signed out. Also: a delete and Sign out leave somebody else who has signed in meanwhile signed in, and the words name the account; "Make the list and add" says when the list was made and the example was not added. Branch fix/stepwise-session-pin, not deployed.
2027-01-01 [decision] Owner ("1jan18:48 yes all"): at a sign-out the page gets a copy of the settings and progress that is nobody's, instead of keeping the last person's on show (this replaces that part of the line above). What is done signed out joins the next account that signs in; the person who signed out finds their own when they are back; a reset or a delete touches nobody else. "Pick up where you left off" follows the same copies. Also: with the browser's storage full, signed-out work is not added and the page says so; a lost answer to making a lesson list no longer makes a second one; Sign out with a token that has run out and no network takes 4 seconds, not 25, and does end the session here. Branch fix/stepwise-session-pin, not deployed.
2027-01-01 [decision] Every StepWise page follows the session this browser holds, also a tab loaded signed out and an embed: such a tab did not hear of a sign-in in another, and its work went to the next person. Work done in a tab that has not heard yet belongs to the person signed in at the time, as does work a page finds left behind when it starts. After a delete a second tab leaves nothing in the deleted copy, and the signed-out notices promise only what the account keeps. Branch fix/stepwise-session-pin, not deployed.
2027-01-02 [decision] A page that starts without a connection, with a stored session that could not be renewed, shows that person as signed in (it said "Sign in" and wrote to their copy): they stay signed in in this browser until the server says the session is over or somebody presses Sign out, and the page syncs as them once the connection is back. A page that shows nobody never holds a person's copy. A page back from the browser's cache reads its copy again. Branch fix/stepwise-session-pin, not deployed.
2027-01-02 [code] D-26 The sync of a person whose data is being deleted ("Delete my StepWise data") stays stopped until the delete has ended, whatever the page hears of them meanwhile; if the delete fails it starts again. Anybody else who signs in meanwhile is followed as before. Branch fix/stepwise-session-pin, not deployed.
2027-01-02 [code] D-27 In that person's other StepWise tabs in this browser the sync of the settings and progress waits too while the delete runs (a save already sent still goes through): the tab that deletes leaves a mark in the browser's storage (stepwise:deleting) and takes it away at the end, and a mark older than two minutes counts for nothing. Branch fix/stepwise-session-pin, not deployed.
