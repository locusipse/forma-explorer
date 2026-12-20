import test from "node:test";
import assert from "node:assert/strict";
import { fixture, viewer } from "./viewer.js";

function setup(t, bad = false) {
  const g = fixture();
  const [feature, service] = ["lending.borrow-a-book", "lending.loans"].map(
    (name) => g.nodes.find((v) => v.name === name).id,
  );
  const owner = g.nodes.findIndex((v) => v.id === service);
  const scenario = (id) => ({
    id,
    title: "Borrow " + id,
    messages: [
      { id: "a", kind: "call", from: feature, to: service, operation: "lend" },
      {
        id: "b",
        kind: "reply",
        from: service,
        to: feature,
        replyTo: "a",
        label: "<img src=x> " + id,
      },
    ],
  });
  const behavior = {
    initial: "a",
    steps: [
      {
        id: "a",
        title: "Open",
        next: [{ event: "lend", guard: "free", to: "b" }],
      },
      { id: "b", title: "Closed" },
    ],
  };
  g.diagrams = {
    [feature]: {
      sequences: [scenario("yes"), scenario("no")],
      activity: {
        ...behavior,
        steps: behavior.steps.map((step, i) => ({
          ...step,
          kind: i ? "final" : "action",
        })),
      },
    },
    [service]: {
      stateMachine: behavior,
      deployments: [{ environment: "demo", host: "test", artifact: "service" }],
    },
    [g.nodes.find((n) => n.kind === "data-model").id]: {
      entities: [
        {
          name: "Copy",
          fields: [{ name: "code", type: "text", unique: true }],
          belongsTo: ["Book"],
        },
      ],
    },
  };
  const ui = viewer(
    t,
    g,
    "#ref=" +
      g.product.id +
      "&view=Map&diagram=sequence&sheet=" +
      feature +
      "/" +
      (bad ? "gone" : "yes"),
  );
  t.after(ui.mount());
  const change = (id, selector = "#diagram select") => {
    const select = ui.q(selector);
    select.value = id;
    select.dispatchEvent(new ui.w.Event("change"));
  };
  return { ...ui, change, feature, owner };
}
test("sequence links preserve operation order, escape text, inspect recipients and switch scenarios", async (t) => {
  const { q, w, until, change, feature, owner, click } = setup(t);
  await until(() => q(".sequence"));
  assert.match(q(".timeline").textContent, /lend.*<img src=x> yes/);
  assert.equal(q(".timeline img"), null);
  assert.equal(q(".message").dataset.act, "participant:" + owner);
  q(".message").click();
  await until(() => q("#body"));
  assert.ok(q(".reply.reverse"));
  change(feature + "/no", "#diagram .choice:last-of-type select");
  assert.match(w.location.hash, /%2Fno/);
  assert.match(q(".reply").textContent, /no/);
  click("back");
  await until(() => q(".reply")?.textContent.includes("yes"));
});
test("state and activity paths, deployment artifacts and class associations use explicit facts", async (t) => {
  const { q, until, change } = setup(t);
  await until(() => q(".sequence"));
  for (const id of ["states", "activity"]) {
    change(id);
    await until(() => q(".routed"));
    assert.ok(q(id === "activity" ? ".uml-step.action" : ".uml-step.state"));
    if (id === "activity") assert.ok(q(".uml-step.final"));
    assert.match(q(".transition").textContent, /lend \[free\]/);
    q(".transition").click();
    assert.match(q(".uml-step:focus").textContent, /Closed/);
  }
  change("deployment");
  assert.match(q(".host-node").textContent, /demo.*test.*service/);
  change("classes");
  assert.match(q(".uml-type").textContent, /Copy.*code.*unique.*Book/);
});
test("a deleted scenario deep link falls back with a notice", async (t) => {
  const { q, until } = setup(t, true);
  await until(() => q(".notice"));
  assert.equal(q(".sheet"), null);
});
