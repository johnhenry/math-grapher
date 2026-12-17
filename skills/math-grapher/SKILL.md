---
name: math-grapher
description: Use the math-grapher MCP server to build reactive spreadsheet-like sessions of cells, evaluate math expressions and analyze graphs (BFS, DFS, Dijkstra, cycles, components) through a closed catalog of ops. Use when a calculation should be recomputed as inputs change, or when you need exact graph results instead of working them out by hand.
---

# Using the math-grapher MCP server

math-grapher runs **sessions** of reactive **cells**. A cell is either a *free*
input (a JSON value you set) or *computed* (defined by an **op** from a fixed
server-side catalog, with arguments that can point at other cells). When you
change an input, dependent computed cells recompute on their next read.
There is no code execution: you can only use the catalog ops.

## When to use it

- Evaluate a math expression with named variables, then re-evaluate with new values.
- Analyze a small graph from an edge list: traversal order, shortest paths,
  cycles, connected components, topological order, adjacency matrix.
- Build a small dependency chain (input -> parse -> analyze) and tweak the input.

Do not use it for: arbitrary code, plotting, large data, or anything that must
outlive the server process (sessions live in memory only).

## Tools

| Tool | Purpose |
| --- | --- |
| `session_open` | Start a session. `kind` is `generic` (empty) or `graph-theory` (pre-wired pipeline). Optional `seed` (cell -> value) and `capabilities`. Returns `{ sessionId }`. |
| `session_define` | Define a computed cell: `{ sessionId, cell, op, args }`. Its description lists every op. |
| `session_set_cell` | Set a free input (any JSON). |
| `session_get_cell` | Read a value (recomputes if stale). |
| `session_list_cells` | List cells with role `free` or `computed` (and the op). |
| `session_explain_cell` | One level of provenance: op, raw args, upstream cells with current values. |
| `session_snapshot` | Export portable state (free values plus define-specs). |
| `session_resume` | Rebuild a session from a snapshot (new `sessionId`). |
| `session_list` | List open sessions (kind, cell count, creation time). |
| `session_close` | Free a session. |

## Core workflow

1. `session_open` (keep the returned `sessionId`; every other tool needs it).
2. `session_set_cell` for inputs, `session_define` for computed cells.
3. `session_get_cell` to read results. Change an input and read again.
4. `session_close` when finished (the server allows 16 open sessions by default).

Arguments to `session_define` may be literal JSON or a live reference
`{"$cell": "name"}`. References are what make a cell reactive.

## Example 1: expression that reacts to an input

```
session_open        { "kind": "generic" }                        -> { "sessionId": "<id>" }
session_set_cell    { "sessionId": "<id>", "cell": "r", "value": 3 }
session_define      { "sessionId": "<id>", "cell": "area", "op": "math_eval",
                      "args": { "expr": "pi * r^2", "vars": { "r": { "$cell": "r" } } } }
session_get_cell    { "sessionId": "<id>", "cell": "area" }      -> { "value": 28.274333882308138 }
session_set_cell    { "sessionId": "<id>", "cell": "r", "value": 10 }
session_get_cell    { "sessionId": "<id>", "cell": "area" }      -> { "value": 314.1592653589793 }
```

`vars` values must resolve to finite numbers. `pi` is a built-in constant.

## Example 2: graph analysis with the preset

```
session_open  { "kind": "graph-theory",
                "seed": { "edgeListText": "A B 4\nA C 2\nC B 1\nB D 5", "startVertex": "A" } }
session_get_cell { "sessionId": "<id>", "cell": "bfsOrder" }     -> { "value": ["A","B","C","D"] }
session_define   { "sessionId": "<id>", "cell": "dist", "op": "graph_dijkstra",
                   "args": { "graph": { "$cell": "parsed" }, "start": { "$cell": "startVertex" } } }
session_get_cell { "sessionId": "<id>", "cell": "dist" }
  -> { "value": [ {"vertex":"A","distance":0}, {"vertex":"B","distance":3},
                  {"vertex":"C","distance":2}, {"vertex":"D","distance":8} ] }
session_set_cell { "sessionId": "<id>", "cell": "startVertex", "value": "D" }
session_get_cell { "sessionId": "<id>", "cell": "bfsOrder" }     -> { "value": ["D","B","A","C"] }
```

The `graph-theory` preset creates free cells `edgeListText`, `directed`
(seeded `false`), `startVertex`, and computed cells `parsed` (a graph),
`analysis` and `bfsOrder`. Edge-list format: one `from to [weight]` per line,
weight defaults to 1, a lone name declares an isolated vertex.
See [references/ops.md](references/ops.md) for every op and value shape.

## Gotchas

- **Define is lazy.** `session_define` returns `{ "ok": true }` even when the
  args are wrong; the error appears on the next `session_get_cell`. Always
  read a cell after defining it.
- **Forward references are allowed.** A `$cell` pointing at a cell that does
  not exist yet is accepted; reading fails until that cell is set.
- **`graph_parse_edge_list` defaults to directed.** Pass `"directed": false`
  for undirected graphs (the preset seeds `directed: false`).
- **Setting a computed cell demotes it** to a plain free input and drops its
  op. Use a new cell name if you want to keep the computation.
- **Graph values are opaque between cells.** Pass a graph by `$cell`
  reference to `graph_*` ops. Reading a graph cell returns a typed
  projection `{ "$type": "graph", directed, vertices, edges }`.
- **Non-finite numbers come back as the strings `"Infinity"`, `"-Infinity"` or
  `"NaN"`** (never `null`; a real `null` stays `null`). You will see them as
  Dijkstra distance to an unreachable vertex, `1/0`, and a name used in `expr`
  but absent from `vars` (that gives `"NaN"`, not an error).
- **A start vertex that is not in the graph is not an error** for BFS/DFS: you get `["Q"]`.
- **Cycles in cell references are rejected** on read with a "Circular dependency" error.
- **Time and size limits.** One read's recompute has a 250 ms budget, a cell
  value or define spec is capped at 256 KiB, a session holds at most 512
  cells. Defaults can be raised by the operator through `MATH_GRAPHER_*`
  environment variables; do not try to work around them.
- **Sessions die with the server.** After a restart every old `sessionId`
  returns "no such session". Use `session_snapshot` before anything risky and
  `session_resume` to rebuild.
- `capabilities` on `session_open` / `session_resume` exist for ops that
  declare a required capability. No catalog op needs one today, so omit it.

## Error handling

Tool errors come back as a normal result with `isError: true` and text
`Error: <message>` (argument-shape problems read `Input validation error: ...`);
the message names the fix. Typical cases:

| Message starts with | What to do |
| --- | --- |
| `no such session` | The session was closed or the server restarted. Reopen or resume a snapshot. |
| `unknown op` | The message lists valid ops; pick one. |
| `cell "x" has no value` | Check `session_list_cells`; set or define it first. |
| `op arg "graph" must be a graph cell` | Pass `{"$cell": "<a graph_parse_edge_list cell>"}`, not text. |
| `bad edge line` / `bad weight` / `edge list is empty` | Fix the edge-list text (`from to [weight]`). |
| `session limit reached` / `cell limit reached` | `session_close` unused sessions or reuse cell names. |
| `Input validation error` | A tool argument has the wrong type or is missing (for example `args` must be an object, `kind` must be `generic` or `graph-theory`). The message names the field. |
| `Circular dependency` | A cell depends on itself through its references; redefine it. |
| `exceeded the ... eval budget` | Simplify the computation; it is too slow for one call. |

## Snapshot and resume

`session_snapshot` returns `{ v: 1, kind, free, defines }`. Pass that object
as `snapshot` to `session_resume`; you get a **new** `sessionId`, computed
cells re-derive on read, and capabilities are not carried over. Computed-cell
caches are not stored.

More worked sequences: [references/workflows.md](references/workflows.md).
