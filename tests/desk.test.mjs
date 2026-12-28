// Checks HATRIX Operations Desk: network, actions, bridge and the link to Sabqa. Scripted model, no provider calls.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { StubDocument } from "./stub_document.mjs";
import { StubOption } from "./stub_option.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const NETWORK = "hatrix_desk";
const BASE = "http://localhost:8081";
const SABQA = "https://ahmedhtmdahi-ship-it.github.io/sabqa-agentic/sabqa_guide";
const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");
globalThis.document = StubDocument.fromHtml(await read("../index.html"), `${BASE}/`);
globalThis.Option = StubOption;
const page = await import("../site-actions.js");
const bridge = await import("../bridge/bridge-actions.js");
const { AssistantMount } = await import("../site.js");

const load = async () => {
  const config = JSON.parse(await read(`../${NETWORK}.network.json`));
  return { config, manifest: JSON.parse(await read("../agent-manifest.json")), network: new AgentNetwork(config, NETWORK) };
};
const scope = { base: BASE, network: NETWORK };
const registry = async (m) => { const r = new ActionRegistry(); await m.registerActions({ register: r.register.bind(r, scope) }); return r; };
const ctxOf = (l, r, model) => ({ network: l.network, manifest: l.manifest, actions: r, baseOrigin: BASE, displayOrigin: "localhost:8081", trace: new TraceBus(), isTop: true, frontMan: l.network.findFrontMan(), history: [], llm: model, confirmWebsiteActions: async () => true });
async function call(agent, name, args) {
  const l = await load(); const ctx = ctxOf(l, await registry(page), new ScriptedModel([]));
  const table = await buildToolTable(ctx, l.network.getAgentSpec(agent), [], null);
  const entry = table.toolByName.get(`website_${name}`);
  assert.ok(entry, `${agent} is not offered website_${name}`);
  return dispatchToolCall(ctx, entry, args, null, []);
}

test("network is valid, has two agents, and calls only Sabqa with the partner rules", async () => {
  const l = await load();
  assert.deepEqual(validateNetwork(l.network).errors, []);
  const front = l.network.getAgentSpec("hatrix_desk");
  assert.ok(front.tools.includes(SABQA) && front.tools.includes("ops_analyst"));
  assert.ok(front.instructions.includes("Partner tools ask another site's assistant"));
  assert.ok(front.instructions.includes("Never put names, emails, phone numbers or booking codes in a request."));
  assert.ok(front.instructions.includes("This site publishes no prices"));
  assert.deepEqual(l.manifest.allowed_peers, ["https://ahmedhtmdahi-ship-it.github.io"]);
  assert.equal(l.manifest.peer_policy.mode, "closed");
  assert.deepEqual(l.network.getAgentSpec("ops_analyst").tools, ["website_check_orders", "website_draft_sop"]);
});

test("the front agent reads the services, and offers the partner tool", async () => {
  const l = await load();
  const model = new ScriptedModel([{ tool: "website_get_services", arguments: {} }, { text: "done" }]);
  const ctx = ctxOf(l, await registry(page), model);
  const out = await runAgent(ctx, ctx.frontMan, "إيه الخدمات؟", null, []);
  assert.equal(model.toolResults(1)[0].status, "succeeded");
  assert.ok(model.toolNames(0).includes("sabqa_agentic_sabqa_guide"));
  assert.match(out.text, /done/);
  const size = model.calls[0].messages[0].content.length + JSON.stringify(model.calls[0].tools).length;
  assert.ok(size <= 16000, `one call sends ${size} characters`);
});

test("services publish no price and carry the partner's page link", async () => {
  const r = (await call("hatrix_desk", "get_services", {})).result;
  assert.equal(r.services.length, 5);
  assert.ok(!/\d+\s*(جنيه|\$|EGP|USD)/.test(JSON.stringify(r.services)));
  assert.match(r.partner.page, /^https?:\/\//);
});

test("the orders check counts late orders from the pasted table only", async () => {
  const csv = "id,created,due,done\nA-1,2026-12-01,2026-12-05,2026-12-04\nA-2,2026-12-02,2026-12-06,2026-12-09\nA-3,2026-12-10,2026-12-15,\nA-4,2026-12-20,2026-12-30,\nbad,x,y,";
  const r = (await call("ops_analyst", "check_orders", { csv, as_of: "2026-12-24" })).result;
  assert.deepEqual([r.orders, r.done, r.open, r.on_time_done, r.late_done, r.open_and_overdue, r.skipped_count], [4, 2, 2, 1, 1, 1, 1]);
  assert.deepEqual(r.overdue_ids, ["A-3"]);
  assert.equal(r.on_time_rate_pct, 50);
  assert.equal(r.avg_days_late_when_late, 3);
  const noHeader = (await call("ops_analyst", "check_orders", { csv: "a,b\n1,2", as_of: "2026-12-24" })).result;
  assert.equal(noHeader.ok, false);
  const badDate = (await call("ops_analyst", "check_orders", { csv, as_of: "24/12" })).result;
  assert.equal(badDate.ok, false);
});

test("the orders check reads tables as people really paste them, and skips impossible rows", async () => {
  const H = "id,created,due,done\n";
  const run = async (csv, as_of = "2026-12-24") => (await call("ops_analyst", "check_orders", { csv, as_of })).result;
  const one = async (row) => { const r = await run(`${H}ok,2026-12-01,2026-12-05,2026-12-04\n${row}`); return [r.orders, r.skipped_count]; };
  assert.deepEqual(await one("a,2026-02-31,2026-03-05,"), [1, 1]);                 // no such day
  assert.deepEqual(await one("a,2026-12-05,2026-12-09,2026-12-01"), [1, 1]);       // done before it was created
  assert.deepEqual(await one("a,٢٠٢٦-١٢-٠١,٢٠٢٦-١٢-٠٥,"), [2, 0]);
  assert.deepEqual(await one("a,1/12/2026,5/12/2026,"), [2, 0]);
  assert.deepEqual(await one("a,12/31/2026,5/12/2026,"), [1, 1]);                  // day first: there is no month 31
  assert.deepEqual(await one('"محل النور, فرع 2",2026-12-01,2026-12-05,'), [2, 0]);
  assert.deepEqual(await one("محل النور, فرع 2,2026-12-01,2026-12-05,"), [1, 1]);  // cannot tell: skipped and said, never guessed
  const semi = await run("id;created;due;done\nمحل النور, فرع 2;2026-12-01;2026-12-05;");
  assert.deepEqual(semi.overdue_ids, ["محل النور, فرع 2"]);
  assert.equal((await run("\tid\tcreated\tdue\tdone\n1\tA\t2026-12-01\t2026-12-05\t")).orders, 1);  // an empty first header cell
  assert.equal((await run(H + "a,2026-12-01,2026-12-05,", "٢٤/١٢/٢٠٢٦")).open_and_overdue, 1);
  const manifest = JSON.parse(await read("../agent-manifest.json"));
  const ask = JSON.stringify(manifest).match(/id,created,due,done \/ [^"]+/)[0];
  assert.deepEqual([(await run(ask)).orders, (await run(ask)).skipped_count], [2, 0]);   // the site's own sample question
});

test("the SOP draft uses only the visitor's steps", async () => {
  const r = (await call("ops_analyst", "draft_sop", { title: "استلام طلب", trigger: "طلب جديد", owner: "منسق العمليات", steps: ["يتسجل في الشيت", "يتراجع", "يتأكد للعميل"] })).result;
  assert.equal(r.ok, true);
  assert.equal(r.steps, 3);
  assert.match(r.markdown, /1\. يتسجل في الشيت\n2\. يتراجع\n3\. يتأكد للعميل/);
  assert.equal((await call("ops_analyst", "draft_sop", { title: "x", steps: ["واحدة", ""] })).result.ok, false);
});

test("the bridge shares the same three reads with any site, and nothing else", async () => {
  const r = await registry(bridge);
  const entries = r.catalog(scope);
  assert.deepEqual(entries.map((e) => e.name).sort(), ["check_orders", "draft_sop", "get_services"]);
  for (const e of entries) assert.equal(e.effect, "read");
});

test("the page has no template text left", async () => {
  const html = await read("../index.html");
  assert.ok(!html.includes("TODO") && !html.includes("<Site name>"));
  assert.ok(AssistantMount.GREETING.length > 20);
  assert.deepEqual(AssistantMount.DIALOGS, {});
});
