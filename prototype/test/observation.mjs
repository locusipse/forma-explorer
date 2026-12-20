import test from "node:test";
import assert from "node:assert/strict";
import { compare, extract } from "../observation.js";
import { viewer, fixture } from "./viewer.js";
function setup() {
  const graph = fixture(),
    feature = graph.nodes.find((v) => v.kind === "feature"),
    to = graph.nodes.find((v) => v.kind === "service").id;
  const sheet = {
    node: feature,
    value: {
      id: "invoice",
      title: "invoice",
      messages: ["first", "second"].flatMap((id) => [
        { id, from: feature.id, to, kind: "call", operation: "sleep" },
        {
          id: id + "-reply",
          from: to,
          to: feature.id,
          kind: "reply",
          replyTo: id,
        },
      ]),
    },
  };
  graph.diagrams = { [feature.id]: { sequences: [sheet.value] } };
  const g = { ref: graph.product.id, revision: graph.hash };
  const workflow = {
    id: "w",
    version: 1,
    name: "price",
    source_sha256: "a".repeat(64),
  };
  const mapping = {
    product: g.ref,
    graph: g.revision,
    feature: feature.id,
    scenario: "invoice",
    workflow,
    bindings: ["first", "second"].map((key) => ({
      type: "timer",
      key,
      call: key,
      durationMs: 1000,
    })),
  };
  const run = {
    id: "run-1",
    definition_id: "w",
    status: "completed",
    last_event_sequence: 6,
    input: "PRIVATE",
  };
  const history = [
    "workflow.started",
    "timer.scheduled",
    "timer.fired",
    "timer.scheduled",
    "timer.fired",
    "workflow.completed",
  ].map((type, i) => ({
    type,
    id: "e" + i,
    sequence: i + 1,
    at: new Date(1000 * i).toISOString(),
    command_key: i === 0 || i === 5 ? null : i < 3 ? "first" : "second",
    payload: {
      workflow,
      input: "PRIVATE",
      result: "PRIVATE",
      duration_ms: 1000,
    },
  }));
  return { g, sheet, graph, data: extract(run, history, mapping) };
}
test("complete history matches without carrying inputs or results", () => {
  const { g, sheet, data } = setup();
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE|payload/);
  const result = compare(g, sheet, data);
  assert.equal(result.ok, true);
  assert.equal(result.matched, 4);
  assert.equal(result.observed[1].elapsed, 1000);
});
test("revision, source, mapping and incomplete evidence are checked", () => {
  for (const mutate of [
    (d) => (d.mapping.graph = "changed"),
    (d) => d.mapping.workflow.version++,
    (d) => (d.mapping.feature = "other"),
    (d) => d.events.pop(),
    (d) => (d.events[2].seq = 1),
    (d) => (d.events[3].id = d.events[1].id),
    (d) => d.mapping.bindings.push(d.mapping.bindings[0]),
  ]) {
    const { g, sheet, data } = setup();
    mutate(data);
    assert.throws(() => compare(g, sheet, data));
  }
});
test("changed duration, parallel schedules and unknown events do not count as a clean run", () => {
  const { g, sheet, data } = setup();
  data.events[1].durationMs = 999;
  assert.equal(compare(g, sheet, data).matched, 3);
  data.events[1].durationMs = 1000;
  Object.assign(data.events[2], {
    type: "timer.scheduled",
    key: "second",
    durationMs: 1000,
  });
  Object.assign(data.events[3], { type: "timer.fired", key: "first" });
  const parallel = compare(g, sheet, data);
  assert.equal(parallel.ok, false);
  assert.equal(parallel.matched, 2);
  data.events[3].type = "timer.cancelled";
  assert.equal(compare(g, sheet, data).other.length, 1);
});
test("activity outcomes correlate by activity ID and expose retries", () => {
  const { g, sheet, data } = setup();
  data.mapping.bindings[0].type = "activity";
  Object.assign(data.events[1], { type: "activity.scheduled", activity: "a" });
  Object.assign(data.events[2], { type: "activity.completed", activity: "a" });
  assert.ok(compare(g, sheet, data).ok);
  data.events[2].activity = "b";
  assert.equal(compare(g, sheet, data).other.length, 1);
  data.events[2].type = "activity.retry_scheduled";
  assert.equal(compare(g, sheet, data).ok, false);
});
test("file import, comparison, history and closing preserve the authored sequence", async (t) => {
  const { graph, data } = setup();
  const { q, mount, until, w, click } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=sequence",
  );
  t.after(mount());
  await until(() => q("#runfile"));
  const input = q("#runfile");
  Object.defineProperty(input, "files", {
    value: [{ text: async () => JSON.stringify(data) }],
  });
  await input.onchange();
  await until(() => q(".matched"));
  assert.match(w.location.hash, /run=run-1/);
  assert.equal(q(".trace-events tbody").children.length, 6);
  click("clear-run");
  assert.ok(q(".sequence"));
  assert.equal(q(".trace-pair"), null);
  click("back");
  await until(() => q(".matched"));
});

function forkFixture() {
  const state = setup();
  const { run, mapping } = state.data;
  state.sheet.value.parallel = true;
  mapping.group = "verify";
  for (const b of mapping.bindings) {
    b.type = "activity";
    b.item = b.call;
  }
  const history = (types, key) =>
    types.map((type, i) => ({
      type,
      id: "e" + i,
      sequence: i + 1,
      at: new Date(1000 * i).toISOString(),
      command_key: key,
      activity_id: type.startsWith("activity.") ? "activity-" + key : null,
      payload: {
        input: "PRIVATE",
        result: "PRIVATE",
        error: { message: "PRIVATE" },
      },
    }));
  const parent = history(
    [
      "workflow.started",
      "children.requested",
      "children.resolved",
      "workflow.completed",
    ],
    "verify",
  );
  parent[0].payload.workflow = run.workflow;
  Object.assign(parent[1].payload, { concurrency: 2, item_count: 2 });
  Object.assign(parent[2].payload, { total: 2, succeeded: 2 });
  const children = ["second", "first"].map((key) => {
    const events = history(
      [
        "workflow.started",
        "activity.scheduled",
        ...(key === "second" ? ["activity.retry_scheduled"] : []),
        "activity.completed",
        "workflow.completed",
      ],
      key,
    );
    Object.assign(events[0].payload, {
      parent_run_id: run.id,
      item_key: key,
      command_key: "verify",
    });
    events[2].payload.attempt_id = "a";
    if (key === "second") {
      events[2].payload.retry_at = new Date(2100).toISOString();
      events[3].payload.attempt_id = "b";
    }
    return {
      run: { id: key, last_event_sequence: events.length, status: "completed" },
      history: events,
    };
  });
  state.data = extract(
    { ...run, definition_id: run.workflow.id, last_event_sequence: 4 },
    parent,
    mapping,
    children,
  );
  return state;
}

test("fan-out matches by group and item, preserves attempts and strips payloads", () => {
  const { g, sheet, data } = forkFixture();
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE/);
  const result = compare(g, sheet, data);
  assert.ok(result.ok);
  assert.deepEqual(
    result.branches.map((b) => b.child.id),
    ["first", "second"],
  );
  assert.equal(result.branches[1].retries[0].attempt, "a");
  assert.equal(result.branches[1].observed[1].event.attempt, "b");
});
test("partial groups, failed joins, repeated attempts and unrelated retries need review", () => {
  for (const change of [
    (d) => d.children.pop(),
    (d) => (d.events[2].succeeded = 1),
    (d) => (d.events[1].concurrency = 1),
    (d) => (d.children[0].events[2].activity = "different"),
    (d) => (d.children[0].events[3].attempt = "a"),
    (d) => (d.children[0].group = "different"),
    (d) => {
      const c = d.children[0];
      c.status = "failed";
      c.events.at(-1).type = "workflow.failed";
    },
  ]) {
    const { g, sheet, data } = forkFixture();
    change(data);
    assert.equal(compare(g, sheet, data).ok, false);
  }
});
test("foreign children, duplicate items and gaps invalidate the observation", () => {
  for (const change of [
    (d) => (d.children[0].parent = "foreign"),
    (d) => (d.children[0].item = "first"),
    (d) => d.children[0].events.splice(2, 1),
  ]) {
    const { g, sheet, data } = forkFixture();
    change(data);
    assert.throws(() => compare(g, sheet, data));
  }
});
test("discovery restores a deep link and skips unrelated graph revisions", async (t) => {
  const { graph, data } = forkFixture();
  const { q, mount, w, until, click } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=sequence&run=run-1",
  );
  const fetch = w.fetch;
  const stale = structuredClone(data);
  stale.mapping.graph = "other";
  stale.run.id = "stale";
  w.fetch = async (path) =>
    path.endsWith("centurion-runs.json")
      ? { ok: true, json: async () => ({ runs: [stale, data] }) }
      : fetch(path);
  t.after(mount());
  await until(() => q(".fork .matched"));
  assert.equal(q("#runlist select").options.length, 2);
  assert.match(q(".fork").textContent, /Retry scheduled \(\+100 ms\)/);
  click("clear-run");
  await until(() => q(".sequence"));
  assert.match(q("#content").textContent, /Wait for all branches/);
});

function nestedFixture() {
  const state = forkFixture();
  const { data } = state;
  const branch = data.children[0];
  branch.events = structuredClone(data.events);
  branch.last = branch.events.length;
  const leaves = structuredClone(data.children);
  leaves[0] = forkFixture().data.children[0];
  for (const leaf of leaves) {
    leaf.parent = branch.id;
    leaf.id = "leaf-" + leaf.item;
  }
  data.children.unshift(...leaves);
  data.mapping.bindings[1] = {
    type: "group",
    item: "second",
    call: "second",
    key: "verify",
    bindings: structuredClone(data.mapping.bindings),
  };
  return state;
}
test("nested groups scope repeated keys by parent and require successful descendants", () => {
  const { g, sheet, data } = nestedFixture();
  assert.ok(compare(g, sheet, data).ok);
  const leaf = data.children[0];
  leaf.status = "failed";
  leaf.events.at(-1).type = "workflow.failed";
  const result = compare(g, sheet, data);
  assert.equal(result.matched, 1);
  assert.equal(result.branches[1].nested.matched, 1);
  assert.equal(result.ok, false);
  leaf.parent = leaf.id;
  assert.throws(() => compare(g, sheet, data), /cyclic/);
});
test("live cursors permit outstanding children but reject gaps and contradictory terminal events", () => {
  const { g, sheet, data } = nestedFixture();
  data.run.status = "waiting_children";
  assert.throws(() => compare(g, sheet, data));
  data.events.length = data.run.last = 2;
  assert.equal(compare(g, sheet, data).ok, false);
  data.children[0].status = "waiting_retry";
  data.children[0].events.length = data.children[0].last = 3;
  assert.equal(compare(g, sheet, data).matched, 1);
  data.children[0].events[2].seq = 5;
  assert.throws(() => compare(g, sheet, data));
});
test("an open comparison follows child-only changes then cancellation without losing history state", async (t) => {
  const { graph, data } = nestedFixture();
  const { q, mount, w, until } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=sequence&run=run-1",
  );
  const fetch = w.fetch;
  let refresh;
  const later = w.setTimeout.bind(w);
  w.setTimeout = (fn, ms, ...args) => {
    if (ms === 2000) {
      refresh = fn;
      return 0;
    }
    return later(fn, ms, ...args);
  };
  data.run.status = "waiting_children";
  data.events.length = data.run.last = 2;
  const leaf = data.children[0];
  leaf.status = "waiting_retry";
  leaf.events.length = leaf.last = 3;
  w.fetch = async (path) =>
    path.endsWith("centurion-runs.json")
      ? { ok: true, json: async () => ({ runs: [structuredClone(data)] }) }
      : fetch(path);
  t.after(mount());
  await until(() => q(".track.running, .track .running") && refresh);
  q("details").open = true;
  leaf.status = "failed";
  leaf.events.push({
    id: "fail",
    seq: 4,
    type: "workflow.failed",
    at: new Date(4000).toISOString(),
  });
  leaf.last++;
  await refresh();
  await until(() => q(".track .trace-failed"));
  assert.ok(q("details").open);
  data.run.status = "cancelled";
  data.events.push({
    id: "cancel",
    seq: 3,
    type: "workflow.cancelled",
    at: new Date(5000).toISOString(),
  });
  data.run.last++;
  await refresh();
  await until(() => q('.fork[data-status="cancelled"]'));
  assert.ok(q("details").open);
  assert.equal(q(".trace-summary .matched"), null);
});

function authoredFixture() {
  const state = nestedFixture();
  const { data, sheet } = state;
  const outer = sheet.value.messages[2];
  const ids = ["tax", "discount"];
  outer.fanOut = {
    messages: ids.flatMap((id) => [
      { kind: "call", id, operation: "check", from: outer.to, to: outer.from },
      {
        kind: "reply",
        id: id + "-ok",
        label: "Passed",
        replyTo: id,
        from: outer.from,
        to: outer.to,
      },
    ]),
  };
  const rules = data.mapping.bindings[1].bindings;
  rules.forEach((r, i) => (r.call = ids[i]));
  rules.reverse();
  return state;
}
test("nested mappings use authored call IDs regardless of binding and history order", () => {
  const { g, sheet, data } = authoredFixture();
  const result = compare(g, sheet, data);
  assert.ok(result.ok);
  assert.deepEqual(
    result.branches[1].nested.branches.map((b) => [
      b.messages[0].id,
      b.child.item,
    ]),
    [
      ["tax", "first"],
      ["discount", "second"],
    ],
  );
  for (const change of [
    (r) => r.bindings.pop(),
    (r) => (r.bindings[0].call = "missing"),
    (r) => (r.bindings[1].call = "discount"),
    (r) => (r.type = "activity"),
    (r) => r.bindings.push({ ...r.bindings[0], call: "extra", item: "extra" }),
  ]) {
    const copy = structuredClone(data);
    change(copy.mapping.bindings[1]);
    assert.throws(() => compare(g, sheet, copy));
  }
});
test("authored branches render between the enclosing call and return before importing evidence", async (t) => {
  const { graph } = authoredFixture();
  const { q, mount, until } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=sequence",
  );
  t.after(mount());
  await until(() => q(".fan-group"));
  const group = q(".fan-group");
  assert.equal(group.querySelectorAll(".fan-branch").length, 2);
  assert.ok(group.previousElementSibling.querySelector(".call"));
  assert.ok(group.nextElementSibling.querySelector(".reply"));
  assert.match(group.textContent, /Join all · 2 replies/);
  assert.notEqual(
    group.querySelector(".fan-return").dataset.act,
    group.querySelector("button").dataset.act,
  );
});

function mixedFixture() {
  const fixture = authoredFixture();
  const { sheet, data } = fixture;
  const { mapping } = data;
  const timer = (key) => ({ call: key, key, type: "timer", durationMs: 1000 });
  const pair = (key) => [
    { ...sheet.value.messages[0], id: key },
    { ...sheet.value.messages[1], id: key + "-ok", replyTo: key },
  ];
  function wrap(run, commands, group, bindings, first, last) {
    const events = (key) =>
      ["scheduled", "fired"].map((action) => ({
        type: "timer." + action,
        key,
        durationMs: 1000,
      }));
    run.events.splice(1, 0, ...events(first));
    run.events.splice(-1, 0, ...events(last));
    run.events.forEach((e, i) =>
      Object.assign(e, {
        seq: i + 1,
        id: "event" + i,
        at: new Date(i * 1000).toISOString(),
      }),
    );
    run.last = run.events.length;
    return {
      messages: [
        ...pair(first),
        { id: group, kind: "parallel", fanOut: { messages: commands } },
        ...pair(last),
      ],
      bindings: [
        timer(last),
        { call: group, type: "group", key: "verify", bindings },
        timer(first),
      ],
    };
  }
  const price = sheet.value.messages[2],
    pricing = mapping.bindings[1];
  const nested = wrap(
    data.children[2],
    price.fanOut.messages,
    "quote",
    pricing.bindings,
    "load",
    "publish",
  );
  price.sequence = { messages: nested.messages };
  delete price.fanOut;
  pricing.type = "sequence";
  pricing.bindings = nested.bindings;
  delete pricing.key;
  const root = wrap(
    data,
    sheet.value.messages,
    "checks",
    mapping.bindings,
    "prepare",
    "finalize",
  );
  data.run.last = data.last;
  delete mapping.group;
  mapping.bindings = root.bindings;
  sheet.value.messages = root.messages;
  sheet.value.parallel = false;
  return fixture;
}
test("mixed sequences match by ID and enforce joins at both levels", () => {
  const { g, sheet, data } = mixedFixture();
  const result = compare(g, sheet, data);
  assert.ok(result.ok);
  assert.equal(result.steps[1].nested.branches[1].ordered.matched, 3);
  for (const target of ["root", "pricing"]) {
    const copy = structuredClone(data);
    const history = target === "root" ? copy.events : copy.children[2].events;
    const join = history[4],
      early = history[5];
    history[4] = { ...early, seq: 5 };
    history[5] = { ...join, seq: 6 };
    const bad = compare(g, sheet, copy);
    assert.equal(bad.ok, false);
    const steps =
      target === "root"
        ? bad.steps
        : bad.steps[1].nested.branches[1].ordered.steps;
    assert.equal(steps[2].status, "Order differs");
  }
});
test("mixed sequences reject missing, ambiguous and incompatible bindings", () => {
  for (const change of [
    (b) => b.pop(),
    (b) => (b[0].key = b[2].key),
    (b) => (b[1].type = "timer"),
    (b) => (b[1].bindings[1].type = "group"),
  ]) {
    const { g, sheet, data } = mixedFixture();
    change(data.mapping.bindings);
    assert.throws(() => compare(g, sheet, data));
  }
});
test("steps after an outstanding join wait and become unreached after cancellation", () => {
  const { g, sheet, data } = mixedFixture();
  data.events.length = data.run.last = 4;
  data.run.status = "waiting_children";
  assert.deepEqual(
    compare(g, sheet, data).steps.map((s) => s.status),
    ["Matched", "In progress", "Waiting"],
  );
  data.run.status = "cancelled";
  data.run.last++;
  data.events.push({
    id: "cancel",
    type: "workflow.cancelled",
    at: new Date(5000).toISOString(),
    seq: 5,
  });
  assert.deepEqual(
    compare(g, sheet, data).steps.map((s) => s.status),
    ["Matched", "Cancelled", "Not reached"],
  );
});

function controlFixture(keys) {
  const state = setup();
  const { sheet, data } = state;
  const [a, b] = sheet.value.messages;
  const pair = (id) => [
    { ...a, id },
    { ...b, id: id + "-ok", replyTo: id },
  ];
  const timer = (id) => ({
    call: id,
    key: id,
    type: "timer",
    durationMs: 1000,
  });
  const cases = ["standard", "review"];
  sheet.value.messages = [
    {
      kind: "alt",
      id: "route",
      choice: {
        cases: cases.map((id) => ({
          id,
          guard: "Use " + id,
          messages: pair(id),
        })),
      },
    },
    {
      kind: "loop",
      id: "lines",
      loop: { min: 0, max: 2, guard: "More lines", messages: pair("inspect") },
    },
    ...pair("save"),
  ];
  data.mapping.bindings = [
    {
      type: "alt",
      call: "route",
      key: "route",
      cases: cases.map((id) => ({ id, bindings: [timer(id)] })),
    },
    { type: "loop", call: "lines", key: "lines", bindings: [timer("inspect")] },
    timer("save"),
  ];
  const [start, schedule, fire] = data.events;
  data.events = [
    start,
    ...keys.flatMap((key) => [
      { ...schedule, key },
      { ...fire, key },
    ]),
    data.events.at(-1),
  ].map((e, i) => ({
    ...e,
    id: "event-" + i,
    seq: i + 1,
    at: new Date(i * 1000).toISOString(),
  }));
  data.run.last = data.events.length;
  return state;
}
const standard = "route/standard/standard",
  review = "route/review/review",
  one = "lines/1/inspect",
  two = "lines/2/inspect";
test("choices select exactly one path and distinguish skipped from completed iterations", () => {
  for (const [keys, name, n] of [
    [[standard, "save"], "standard", 0],
    [[review, one, "save"], "review", 1],
    [[review, one, two, "save"], "review", 2],
  ]) {
    const { g, sheet, data } = controlFixture(keys);
    const r = compare(g, sheet, data);
    assert.ok(r.ok);
    assert.deepEqual(
      r.steps[0].path.paths.filter((c) => c.taken).map((c) => c.id),
      [name],
    );
    assert.equal(r.steps[1].path.iterations.length, n);
  }
});
test("unknown, missing and conflicting paths, gapped and excess iterations cannot match", () => {
  for (const [keys, index, issue] of [
    [[standard, review, "save"], 0, "Multiple paths"],
    [["route/foreign/other", "save"], 0, "Unknown path"],
    [["save"], 0, "Missing path"],
    [[review, two, "save"], 1, "Iteration order differs"],
    [[review, one, two, one, "save"], 1, "Iteration order differs"],
    [[review, one, two, "lines/3/inspect", "save"], 1, "Above maximum"],
  ]) {
    const { g, sheet, data } = controlFixture(keys);
    const r = compare(g, sheet, data);
    assert.equal(r.ok, false);
    assert.equal(r.steps[index].status, issue);
  }
  const { g, sheet, data } = controlFixture([review, "save"]);
  sheet.value.messages[1].loop.min = 1;
  assert.equal(compare(g, sheet, data).steps[1].status, "Below minimum");
  data.mapping.bindings[0].cases.pop();
  assert.throws(() => compare(g, sheet, data));
});
test("active and interrupted loop histories cannot report an unproven exit", () => {
  const { g, sheet, data } = controlFixture([review, one, two]);
  data.events.length = data.run.last = 3;
  data.run.status = "running";
  assert.equal(compare(g, sheet, data).steps[1].status, "Waiting");
  const active = controlFixture([review, one, two]).data;
  active.events.length = active.run.last = 6;
  active.run.status = "waiting_timer";
  const step = compare(g, sheet, active).steps[1];
  assert.equal(step.status, "In progress");
  assert.deepEqual(
    step.path.iterations.map((i) => i.ok),
    [true, false],
  );
  active.run.status = "cancelled";
  active.run.last++;
  active.events.push({
    seq: 7,
    id: "cancel",
    at: new Date(7000).toISOString(),
    type: "workflow.cancelled",
  });
  assert.deepEqual(
    compare(g, sheet, active).steps.map((s) => s.status),
    ["Matched", "Cancelled", "Not reached"],
  );
});
test("guard text is escaped and iteration details show individual events", async (t) => {
  const { data, graph, sheet } = controlFixture([review, one, two, "save"]);
  sheet.value.messages[0].choice.cases[1].guard = "<img src=x>";
  const { q, w, mount, until } = viewer(
    t,
    graph,
    "#ref=" + graph.product.id + "&view=Map&diagram=sequence&run=run-1",
  );
  const fetch = w.fetch;
  w.fetch = async (url) =>
    url.endsWith("centurion-runs.json")
      ? { ok: true, json: async () => ({ runs: [data] }) }
      : fetch(url);
  t.after(mount());
  await until(() => q(".iteration-list"));
  assert.equal(q(".mixed img"), null);
  assert.match(q(".taken").textContent, /<img src=x>/);
  assert.equal(q(".iteration-list").querySelectorAll("details").length, 2);
  assert.match(q(".iteration-list details").textContent, /#4 → #5/);
});

test("a loop inside a selected path scopes repeated command keys", () => {
  const { g, sheet, data } = controlFixture([
    "route/review/lines/1/inspect",
    "route/review/lines/2/inspect",
    "save",
  ]);
  const messages = sheet.value.messages;
  messages[0].choice.cases[1].messages = messages.splice(1, 1);
  const bindings = data.mapping.bindings;
  bindings[0].cases[1].bindings = bindings.splice(1, 1);
  const result = compare(g, sheet, data);
  assert.ok(result.ok);
  assert.equal(
    result.steps[0].path.paths[1].result.steps[0].path.iterations.length,
    2,
  );
  data.events[3].key = "route/standard/standard";
  assert.equal(compare(g, sheet, data).ok, false);
});

function recoveryFixture() {
  const x = setup();
  const { sheet, data } = x;
  sheet.value.messages[0].retry = { maxAttempts: 2, recovery: "backup" };
  data.mapping.bindings[0] = {
    key: "first",
    call: "first",
    type: "activity",
    recoveryKey: "fallback",
  };
  const events = [
    "scheduled",
    "retry_scheduled",
    "failed",
    "scheduled",
    "completed",
  ].map((action, i) => ({
    id: "activity-" + i,
    type: "activity." + action,
    activity: i < 3 ? "a" : "b",
    key: i < 3 ? "first" : "fallback",
    attempt: action === "scheduled" ? undefined : "try-" + i,
  }));
  data.events.splice(1, 2, ...events);
  data.run.last = data.events.length;
  data.events.forEach((e, i) => {
    e.seq = i + 1;
    e.at = new Date(i * 1000).toISOString();
  });
  return x;
}
test("recovery replies at backup completion and preserves the failed attempts", () => {
  const { g, sheet, data } = recoveryFixture();
  const r = compare(g, sheet, data);
  assert.equal(r.ok, true);
  assert.equal(r.observed[1].event, data.events[5]);
  assert.equal(r.observed[1].elapsed, 4000);
  assert.equal(r.policies[0].status, "Recovered");
  assert.deepEqual(r.policies[0].primary, data.events.slice(2, 4));
});
test("reject early, misidentified, duplicate and failed recovery", () => {
  for (const mutate of [
    (e, m) => (m.retry.maxAttempts = 3),
    (e) => (e[3].type = "activity.retry_scheduled"),
    (e) => (e[3].type = "activity.completed"),
    (e) => (e[3].activity = "other"),
    (e) => (e[4].activity = "a"),
    (e) => (e[5].activity = "a"),
    (e) => (e[5].attempt = e[2].attempt),
    (e) => (e[5].key = "wrong"),
    (e) => (e[5].type = "activity.failed"),
  ]) {
    const { g, sheet, data } = recoveryFixture();
    mutate(data.events, sheet.value.messages[0]);
    assert.equal(compare(g, sheet, data).ok, false, String(mutate));
  }
});
test("retry mappings require a distinct fallback only when authored", () => {
  for (const key of [undefined, "first", "second"]) {
    const { g, sheet, data } = recoveryFixture();
    data.mapping.bindings[0].recoveryKey = key;
    assert.throws(() => compare(g, sheet, data), /recovery key/);
  }
});
