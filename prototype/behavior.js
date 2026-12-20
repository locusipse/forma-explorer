import ELK from "elkjs/lib/elk.bundled.js";
import { esc } from "@locusipse/ui-framework";

// Keep the text and keyboard controls available while the layout runs.
// A late layout can only replace its own, still-mounted list.
export async function drawBehavior(list, model) {
  const positions = new Map(model.steps.map((s, i) => [s.id, i]));
  const edges = [];
  const children = model.steps.map((v, i) => {
    for (const t of v.next ?? []) {
      const text = t.event + (t.guard ? " [" + t.guard + "]" : "");
      edges.push({
        id: "e" + edges.length,
        sources: ["n" + i],
        targets: ["n" + positions.get(t.to)],
        labels: [
          { text, width: 160, height: Math.ceil(text.length / 16) * 20 + 14 },
        ],
      });
    }
    return {
      id: "n" + i,
      width: 192,
      height: Math.ceil(v.title.length / 17) * 20 + 48,
    };
  });
  if (!edges.length) return;
  const layout = await new ELK().layout({
    id: "diagram",
    children,
    edges,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "36",
      "elk.layered.spacing.nodeNodeBetweenLayers": "42",
    },
  });
  if (!list.isConnected) return;
  const rect = (v) =>
    "left:" +
    v.x +
    "px;top:" +
    v.y +
    "px;width:" +
    v.width +
    "px;height:" +
    v.height +
    "px";
  let arrows = "",
    labels = "",
    nodes = "";
  for (const edge of layout.edges) {
    for (const section of edge.sections) {
      const points = [
        section.startPoint,
        ...(section.bendPoints ?? []),
        section.endPoint,
      ];
      arrows +=
        '<polyline points="' +
        points.map((p) => p.x + "," + p.y).join(" ") +
        '" marker-end="url(#transition-tip)"/>';
    }
    const t = edge.labels[0],
      dest = Number(edge.targets[0].slice(1));
    labels +=
      '<button class="transition" style="' +
      rect(t) +
      '" data-act="transition:' +
      dest +
      '" aria-label="' +
      esc(t.text + " → " + model.steps[dest].title) +
      '">' +
      esc(t.text) +
      "</button>";
  }
  for (const c of layout.children) {
    const step = model.steps[Number(c.id.slice(1))];
    nodes +=
      '<section class="uml-step" style="' +
      rect(c) +
      '" tabindex="-1">' +
      (step.id === model.initial
        ? '<span class="start">● Initial</span>'
        : "") +
      "<h3>" +
      esc(step.title) +
      "</h3>" +
      (!step.next?.length ? "<small>End</small>" : "") +
      "</section>";
  }
  list.classList.add("routed");
  list.style.width = layout.width + "px";
  list.style.height = layout.height + "px";
  list.innerHTML =
    '<svg width="' +
    layout.width +
    '" height="' +
    layout.height +
    '" aria-hidden="true" fill="none" stroke="#697b9a" stroke-width="1.6"><defs><marker id="transition-tip" orient="auto" refX="8" refY="4" markerWidth="8" markerHeight="8"><path d="M0 0 L8 4 L0 8" fill="#697b9a" stroke="none"/></marker></defs>' +
    arrows +
    "</svg>" +
    nodes +
    labels;
}
