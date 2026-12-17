# Op catalog

Use these as the `op` argument of `session_define`. `session_define`'s own
tool description is generated from the same catalog, so it is always current.
Arguments may be literals or `{"$cell": "name"}` references (also nested
inside objects and arrays).

| Op | args | value |
| --- | --- | --- |
| `math_eval` | `expr: string`, `vars?: { name: number }` | number |
| `graph_parse_edge_list` | `text: string`, `directed?: boolean` (default `true`) | graph |
| `graph_analyze` | `graph` (a graph cell) | analysis object (below) |
| `graph_bfs` | `graph`, `start: string` | string[] |
| `graph_dfs` | `graph`, `start: string` | string[] |
| `graph_dijkstra` | `graph`, `start: string` | `[{ vertex, distance }]` |

## math_eval

`expr` is an expression in the closed @johnhenry/math grammar (operators
`+ - * / ^`, parentheses, functions such as `sin` and `sqrt`, constant `pi`).
Every name in `vars` must be a finite number (literal or a cell that
resolves to one). Syntax errors read `Unexpected token at N: ...`.
Examples verified: `"x*2+1"` with `x = 4` gives `9`; `"sqrt(16)+sin(0)"` gives `4`.

## Graph ops

`graph_parse_edge_list` text format, one item per line:

```
A B 4      edge A -> B, weight 4
C D        weight defaults to 1
E          isolated vertex
```

More than three tokens or a non-numeric weight is an error; empty text is an error.

`graph_analyze` value shape:

```
{ hasCycle, connectedComponents, stronglyConnectedComponents,
  topologicalOrder,                 // null when the graph has a cycle or is undirected
  adjacencyMatrix: { matrix, order } }   // "Infinity" where there is no edge, 0 on the diagonal
```

For the graph `A B 1 / B C 1` parsed directed: `hasCycle: false`,
`topologicalOrder: ["A","B","C"]`, `connectedComponents: [["A","B","C"]]`,
`matrix: [[0,1,"Infinity"],["Infinity",0,1],["Infinity","Infinity",0]]`. Add `C A` and
`hasCycle` becomes `true` and `topologicalOrder` becomes `null`.
For undirected graphs the strongly-connected-components output is not
meaningful; use `connectedComponents`.

`graph_dijkstra` returns an entry for every vertex; unreachable ones have
`distance: "Infinity"` (a string; JSON has no infinity). Weights are the edge weights (default 1).
