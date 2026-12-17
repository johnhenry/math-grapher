/** Deterministic tool-call script shared by the baseline fixture capture and the equivalence test. */
export interface Step { name: string; args: Record<string, unknown> }
// "$s1"/"$s2" are replaced with the ids returned by the 1st/2nd session_open.
export const SCENARIO: Step[] = [
  { name: "session_open", args: { kind: "graph-theory", seed: { edgeListText: "A B 4\nB C 2\nA C 9", directed: false, startVertex: "A" } } },
  { name: "session_list", args: {} },
  { name: "session_list_cells", args: { sessionId: "$s1" } },
  { name: "session_get_cell", args: { sessionId: "$s1", cell: "bfsOrder" } },
  { name: "session_get_cell", args: { sessionId: "$s1", cell: "parsed" } },
  { name: "session_set_cell", args: { sessionId: "$s1", cell: "startVertex", value: "C" } },
  { name: "session_get_cell", args: { sessionId: "$s1", cell: "bfsOrder" } },
  { name: "session_explain_cell", args: { sessionId: "$s1", cell: "bfsOrder" } },
  { name: "session_snapshot", args: { sessionId: "$s1" } },
  { name: "session_open", args: { kind: "generic" } },
  { name: "session_set_cell", args: { sessionId: "$s2", cell: "x", value: 3 } },
  { name: "session_define", args: { sessionId: "$s2", cell: "y", op: "nope", args: {} } },
  { name: "session_get_cell", args: { sessionId: "00000000-0000-4000-8000-000000000000", cell: "x" } },
  { name: "session_close", args: { sessionId: "$s2" } },
  { name: "session_close", args: { sessionId: "$s2" } },
];

interface CallerClient { callTool(p: { name: string; arguments: Record<string, unknown> }): Promise<unknown> }

/** Runs SCENARIO and returns results with generated session ids normalised to s1/s2/... so output is comparable across runs. */
export async function runScenario(client: CallerClient): Promise<unknown[]> {
  const ids: string[] = [];
  const subst = (v: unknown): unknown => (typeof v === "string" && /^\$s\d+$/.test(v) ? ids[Number(v.slice(2)) - 1] : v);
  const norm = (text: string): string => ids.reduce((t, id, i) => t.split(id).join(`s${i + 1}`), text).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<timestamp>");
  const out: unknown[] = [];
  for (const step of SCENARIO) {
    const args = Object.fromEntries(Object.entries(step.args).map(([k, v]) => [k, subst(v)]));
    const r = (await client.callTool({ name: step.name, arguments: args })) as { content: Array<{ type: string; text: string }>; isError?: boolean };
    if (step.name === "session_open" && !r.isError) ids.push(JSON.parse(r.content[0]!.text).sessionId);
    out.push({ step, result: JSON.parse(norm(JSON.stringify(r))) });
  }
  return out;
}
