# Worked workflows

All sequences below were run against the real server.

## Explain a result

```
session_explain_cell { "sessionId": "<id>", "cell": "area" }
-> { "cell": "area", "role": "computed", "op": "math_eval",
     "args": { "expr": "pi * r^2", "vars": { "r": { "$cell": "r" } } },
     "dependencies": [ { "cell": "r", "value": 10 } ], "value": 314.1592653589793 }
```

One level only. To go deeper, call it again on a listed dependency's `cell`.

## Free vs computed, and demotion

`session_list_cells` after setting `area` directly (it was computed):

```
[ {"cell":"r","role":"free"}, {"cell":"area","role":"free"}, ... ]
```

The `op` entry is gone; the cell no longer recomputes.

## Forward reference

```
session_define   { ..., "cell": "m", "op": "math_eval",
                   "args": { "expr": "x", "vars": { "x": { "$cell": "ghost" } } } }  -> { "ok": true }
session_get_cell { ..., "cell": "m" }
  -> Error: math_eval var "x" must resolve to a finite number, got undefined
session_set_cell { ..., "cell": "ghost", "value": 5 }
session_get_cell { ..., "cell": "m" }                                                -> { "value": 5 }
```

## Snapshot, then resume elsewhere

```
session_snapshot { "sessionId": "<id>" }
-> { "v": 1, "kind": "graph-theory",
     "free": { "edgeListText": "...", "directed": false, "startVertex": "A" },
     "defines": [ { "cell": "parsed", "op": "graph_parse_edge_list", "args": {...} }, ... ] }
session_resume   { "snapshot": <that object> }   -> { "sessionId": "<new id>" }
```

The resumed session lists the same cells and gives the same `bfsOrder`.

## Your own pipeline in a generic session

1. `session_open { "kind": "generic" }`
2. `session_set_cell` `edges` = `"A B\nC D\nE"`
3. `session_define` `p` = `graph_parse_edge_list` `{ "text": {"$cell":"edges"}, "directed": false }`
4. `session_define` `an` = `graph_analyze` `{ "graph": {"$cell":"p"} }`
5. `session_get_cell` `an` -> `connectedComponents: [["A","B"],["C","D"],["E"]]`, `hasCycle: false`

## Recovering from errors

- Wrong op argument type shows up on read, not on define. Redefine the cell
  with the same name (the new definition replaces the old one) and read again.
- After `session limit reached`, call `session_list` and `session_close` the
  sessions you no longer need.
