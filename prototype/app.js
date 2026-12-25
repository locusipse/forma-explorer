import { notes, queue, authorStyles } from "./authoring.js";
import {
  projectOf,
  linkRoute,
  canOpen,
  linkSection,
  markLinks,
  linkBar,
  linkStyles,
} from "./linked.js";
import { reportPanel } from "./product-report.js";
import { driftPanel } from "./drift.js";
import { drawMachine, machineStyles } from "./machine-view.js";
import { comparison, comparisonStyles } from "./compare.js";
import { compare } from "./observation.js";
import { drawExecution } from "./execution.js";
import { drawBehavior } from "./behavior.js";
import { authored, sheets, sheetStyles, renderSheet } from "./authored.js";
import { loadContracts } from "./flows.js";
import { decorate, diagramStyles, relationships } from "./diagram-ui.js";
import { diagram, choices } from "./projections.js";
import { metadata, panel, inspectorStyles, healthStyles } from "./inspector.js";
import {
  columnsFor,
  dependencyPath,
  threadGroups,
  mapGroups,
  lanes,
} from "./analysis.js";
import {
  analysisStyles,
  impactPanel,
  pathBar,
  paintBands,
} from "./analysis-ui.js";
import { choice, createNavigation, hierarchy } from "@locusipse/ui-framework";
import { isRecord, isMap, route as encode, decode } from "./routes.js";
import { overview, styles } from "./overview.js";
import { backend, layoutNetwork } from "./backend.js";
import { createModel } from "./model.js";
import {
  createWorkspace,
  mount,
  icon,
  esc,
  btn,
  tool,
  cap,
  w,
  h,
  space,
  label,
  mono,
  divider,
  field,
  active,
  row,
} from "@locusipse/ui-framework";
const kindIcon = (n) =>
  ({
    system: "Boxes",
    library: "Box",
    outside: "ExternalLink",
    feature: "Zap",
    question: "CircleHelp",
    proposal: "Lightbulb",
    decision: "ScrollText",
    "data-model": "Database",
    service: "Layers",
    "command-line": "SquareTerminal",
  })[n.kind] || "Box";
export function mountApp(
  host,
  {
    baseURL = "/",
    standalone = false,
    links = [],
    route = "",
  } = {},
) {
  host.tabIndex = 0;
  const api = new URL(baseURL, location.href).href.replace(/\/?$/, "/");

  const { sets, base, project, ingest } = createModel();
  const workspace = createWorkspace(host, {
    standalone,
    route,
    accent:
      authorStyles +
      styles +
      analysisStyles +
      inspectorStyles +
      diagramStyles +
      sheetStyles +
      machineStyles +
      comparisonStyles +
      linkStyles +
      ":host{--accent:#5b49bf;--tint:#ece8ff;--pale:#f9f8ff}",
  });
  const { root, $, signal, docs, reader } = workspace;
  const diagnostics = document.createElement("section");
  diagnostics.className = "diagnostics";
  diagnostics.hidden = true;
  root.append(diagnostics);
  const linkbar = document.createElement("div");
  linkbar.className = "linkbar";
  linkbar.hidden = true;
  $("head").before(linkbar);
  // The linked project whose graph is shown, by ID, or "" for the served one.
  // pending is the address to show once its graph is read, and trail the
  // places a person came from.
  let scope = "",
    pending,
    trail = [],
    served,
    refused,
    turn = 0; // Counts changes of scope, to drop what was asked before one.
  const backName = () => trail.at(-1)?.name ?? "the served project";
  const backButton = () =>
    scope ? btn("back-project", "Back to " + backName(), "ArrowLeft", "border") : "";
  function refusal({ error, problems = [] }) {
    refused = true;
    diagnostics.hidden = false;
    const html = `<h2>Forma could not load this graph</h2><p>${esc(error)}</p>
    ${problems.map((p) => `<p><b>${esc(p.file)} · ${esc(String(p.line))} · ${esc(p.code)}</b> ${esc(p.message)}</p>`).join("")}
    <button class="border retry">Retry</button>${backButton()}`;
    // A repeated refusal keeps the buttons, so keyboard focus stays on them.
    if (diagnostics.dataset.html !== html) {
      diagnostics.innerHTML = html;
      diagnostics.dataset.html = html;
    }
    diagnostics.querySelector(".retry").onclick = () => {
      clearTimeout(timer);
      refresh();
    };
  }
  let get, load, detail, query;
  function connect() {
    const at = scope,
      asked = turn;
    ({ get, load, detail, query } = backend(
      api,
      signal,
      (body) => asked === turn && refusal(body),
      at && "projects/" + encodeURIComponent(at) + "/",
    ));
  }
  connect();
  let timer, updateChecks;
  const runs = new Map();
  const health = document.createElement("style");
  root.append(health);
  const modal = $("modal"),
    app = $("app");
  const openGroups = new Set();
  const title = () => "Forma";
  let s,
    g,
    n,
    graph,
    canvas,
    dispose,
    move,
    observer,
    viewPos,
    compact = host.clientWidth < 920,
    navHide = host.clientWidth < 920,
    insHide = host.clientWidth < 720;
  let mobile = host.clientWidth < 720,
    nav,
    drawId = 0,
    inspectId = 0;
  function snapshot() {
    // Nothing is drawn while another graph is read.
    if (!s) return pending?.value ?? {};
    return {
      ...(trail.length ? { trail } : {}),
      cam: viewPos,
      scroll: $("content").scrollTop,
      horizontal: $("content").scrollLeft,
      navScroll: $("navcontent").scrollTop,
      expanded: [...openGroups],
      navHide,
      insHide,
      compact,
      mobile: host.clientWidth < 720,
    };
  }
  // Another project's graph is read before its address can be shown.
  function enter(at, url, value, focus) {
    pending = { url, value, focus };
    trail = value?.trail ?? [];
    clearTimeout(timer);
    if (at !== scope) {
      dismiss();
      scope = at;
      turn++;
      connect();
      drawId++;
      inspectId++;
      updateChecks = null;
      observer?.disconnect();
      dispose?.();
      dispose = canvas = graph = viewPos = g = s = n = undefined;
      discovered.clear();
      openGroups.clear();
      health.textContent = "";
      $("selected").textContent = "";
      $("content").replaceChildren();
      $("inspect").replaceChildren();
    }
    app.inert = true;
    linkbar.hidden = true;
    diagnostics.hidden = false;
    diagnostics.dataset.html = "";
    diagnostics.innerHTML =
      '<p role="status">Opening ' +
      (at ? "the linked project" : "the project") +
      "…</p>" +
      backButton();
    refresh();
  }
  function openLink(link) {
    if (!link || !canOpen(link)) return;
    nav.flush();
    const { trail: _, ...value } = snapshot();
    const from = { url: encode(g, s), value, name: n?.name ?? s.view };
    const url = linkRoute(link);
    enter(link.other_project, url, { trail: [...trail, from].slice(-8) }, true);
    nav.write(url, true);
  }
  function leave() {
    const from = trail.at(-1);
    const url =
      from?.url ?? "#" + new URLSearchParams({ ref: served, view: "Overview" });
    const value = { ...from?.value, trail: trail.slice(0, -1) };
    enter(projectOf(url), url, value, true);
    nav.write(url, true);
  }
  function visit(url, value) {
    const at = projectOf(url);
    if (!g || at !== g.project) return enter(at, url, value);
    trail = value?.trail ?? [];
    openGroups.clear();
    for (const id of Array.isArray(value?.expanded) ? value.expanded : [])
      if (g.byId.has(id)) openGroups.add(id);
    if (value?.compact === compact) navHide = !!value.navHide;
    if (value?.mobile === mobile) insHide = !!value.insHide;
    const next = decode(g, base, url);
    if (
      next.view === "Neighbors" &&
      !project(g, next).nodes.some((v) => v.idx === next.sel)
    ) {
      next.view = "Neighbors";
      next.focus = next.sel;
      value = undefined;
    }
    go(next, true, next.notice ? {} : value || {});
  }
  function linkedSheets(old, next) {
    const m = (runs.get(old.run) ?? discovered.get(old.run))?.mapping;
    if (!m?.stateMachine) return false;
    const ids = [m.stateMachine.owner, m.feature + "/" + m.scenario];
    return ids.includes(old.sheet) && ids.includes(next.sheet);
  }
  function go(next, reset = false, restore = null) {
    if (!restore && s) nav.flush();
    if (next.view !== "Map" || !next.diagram) delete next.sheet;
    if (next.view === "Map" && g.nodes[next.focus])
      openGroups.add(g.nodes[next.focus].id);
    const old = s;
    if (
      next.view !== "Map" ||
      !["sequence", "states", "activity"].includes(next.diagram) ||
      !next.sheet ||
      (old &&
        old.sheet !== next.sheet &&
        old.run === next.run &&
        !restore &&
        !linkedSheets(old, next))
    )
      delete next.run;
    const redraw =
      reset ||
      !old ||
      old.view !== next.view ||
      old.diagram !== next.diagram ||
      old.sheet !== next.sheet ||
      old.run !== next.run ||
      old.focus !== next.focus ||
      old.feature !== next.feature ||
      !!restore;
    s = next;
    n = isMap(s) ? g.nodes[s.sel] : null;
    if (n && !restore?.expanded) {
      for (const a of g.all.path(n.id).slice(0, -1)) openGroups.add(a.id);
    }
    if (!restore && compact) navHide = true;
    if (
      !restore &&
      n &&
      (!old ||
        old.sel !== s.sel ||
        !isMap(old) ||
        s.view === "Neighbors" ||
        (!redraw && s.tab === "Details"))
    )
      insHide = false;
    if (!restore && mobile && ["Map", "Thread"].includes(s.view) && redraw)
      insHide = true;
    app.className = "forma";
    if (standalone)
      document.title = (n?.name || s.view) + " · " + g.name + " · Forma";
    linkbar.hidden = !g.project;
    if (g.project) linkbar.innerHTML = linkBar(g.name, backName());
    panels();
    sidebar();
    if (restore?.navScroll != null)
      $("navcontent").scrollTop = restore.navScroll;
    if (redraw) graph = null;
    top();
    if (redraw) {
      draw(restore?.cam, restore?.scroll);
      $("content").scrollTop = restore?.scroll || 0;
      $("content").scrollLeft = restore?.horizontal || 0;
    } else {
      highlight();
      updatePath();
      if (canvas && old.sel !== s.sel) reveal();
    }
    inspector();
    nav.write(encode(g, s), !restore && !!old);
    header();
  }
  const storeCamera = () => nav?.schedule();
  for (const id of ["navcontent", "content"])
    $(id).addEventListener("scroll", storeCamera, { signal });
  function panels() {
    app.classList.toggle("hide-nav", navHide);
    app.classList.toggle("hide-ins", !n || insHide);
    $("inspect").hidden = !n || insHide;
    storeCamera();
    $("nav").hidden = navHide;
  }
  function projected() {
    return s.view === "Map" && s.diagram;
  }
  function visibleIndex() {
    return graph?.projection?.owner.get(n?.id)?.idx ?? s.sel;
  }
  function highlight() {
    $("selected").textContent =
      '.card[data-id="' +
      visibleIndex() +
      '"]{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent),0 0 0 5px var(--tint),0 4px 12px #20355214;background:var(--pale)}';
    const anchor = graph?.projection?.owner.get(n?.id);
    if (
      anchor &&
      graph.projection.edges.some(
        (e) => e.from === anchor.id || e.to === anchor.id,
      )
    ) {
      $("selected").textContent +=
        ` .surface path[data-from]:not([data-from="${anchor.idx}"]):not([data-to="${anchor.idx}"]){opacity:.18}
 .surface path:is([data-from="${anchor.idx}"],[data-to="${anchor.idx}"]){stroke-width:2.5}`;
    }
  }
  function header() {
    const brand = "Forma";
    $("brand").innerHTML =
      `<button class="brand" data-act="switch" aria-label="Switch product"><span class=logo>${icon("Layers", 23)}</span><div>${brand}<small>${"Architecture"}</small></div>${space}${icon("ChevronsUpDown")}</button>`;
    $("bar").innerHTML =
      tool("left", "PanelLeft", "Toggle navigation") +
      tool("back", "ChevronLeft", "Back") +
      tool("next", "ChevronRight", "Forward") +
      divider() +
      '<nav class="crumb" aria-label="Breadcrumb">' +
      btn("view:Overview", g.name) +
      (n
        ? g.all
            .path(n.id)
            .map(
              (v) =>
                icon("ChevronRight", 13) +
                (v === n
                  ? "<b>" + esc(v.label) + "</b>"
                  : btn(
                      g.tree.children(v.id).length
                        ? "drill:" + v.idx
                        : "focus:" + v.idx,
                      v.label,
                    )),
            )
            .join("")
        : icon("ChevronRight", 13) + "<b>" + s.view + "</b>") +
      "</nav>" +
      space +
      `<button class="search" data-act="search" aria-label="Search workspace">${icon("Search")}<span>Search</span><kbd>⌘ K</kbd></button>` +
      (n
        ? tool(
            "right",
            "PanelRight",
            "Toggle inspector",
            insHide ? "" : "active",
          )
        : "");
    for (const [a, v] of [
      ["back", !nav.canGo(-1)],
      ["next", !nav.canGo(1)],
    ])
      $("bar").querySelector('[data-act="' + a + '"]').disabled = v;
    $("foot").innerHTML =
      btn("about", connection, "Activity", "connection") +
      space +
      tool("shortcuts", "Command", "Keyboard shortcuts");
  }
  function sidebar() {
    const old = $("navcontent").scrollTop;
    const tree = g.tree
      .visible(openGroups)
      .map(({ item: v, depth }) => {
        const children = g.tree.children(v.id).length,
          open = openGroups.has(v.id);
        return (
          `<div class="branch${active(n === v)}" style="--depth:${depth}">` +
          (children
            ? btn(
                "toggle:" + v.idx,
                "",
                open ? "ChevronDown" : "ChevronRight",
                "tool",
                (open ? "Collapse " : "Expand ") + v.name,
                'aria-expanded="' + open + '"',
              )
            : "<span class=stub></span>") +
          btn("focus:" + v.idx, v.label, kindIcon(v), "treeitem", v.name) +
          "</div>"
        );
      })
      .join("");
    const group = (name, items, action) =>
      items.length
        ? label(name + " · " + items.length) +
          items
            .map((v) =>
              row(
                action + ":" + v.idx,
                kindIcon(v),
                v.label,
                v.status || v.system || "",
                "leaf " + v.kind + active(n === v),
              ),
            )
            .join("")
        : "";
    $("navcontent").innerHTML =
      row(
        "view:Overview",
        "Boxes",
        g.name,
        "Product overview",
        active(s.view === "Overview"),
      ) +
      (g.tree.children().length
        ? row(
            "drill:-1",
            "Layers",
            "Architecture map",
            "",
            active(s.view === "Map"),
          )
        : "") +
      row("view:Guide", "BookOpen", "Guide", "", active(s.view === "Guide")) +
      row("queue", "CircleHelp", "Author queue", "", "") +
      label("Architecture") +
      tree +
      group("Features", g.features, "thread") +
      ["decision", "proposal", "question"]
        .map((k) =>
          group(
            cap(k) + "s",
            g.records.filter((v) => v.kind === k),
            "focus",
          ),
        )
        .join("");
    $("navcontent").scrollTop = old;
    const item = $("navcontent").querySelector(".active:not(.tool):not(.run)");
    if (
      item &&
      item.getBoundingClientRect().bottom >
        $("navcontent").getBoundingClientRect().bottom
    )
      item.scrollIntoView({ block: "nearest" });
  }
  function renderRun(sheet, data) {
    if (sheet.machine)
      return drawMachine(
        $("content"),
        g,
        sheet,
        data,
        new Map([...discovered, ...runs]),
      );
    if (sheet.derived) drawExecution($("content"), g, s.diagram, sheet, data);
    else $("content").innerHTML = comparison(g, sheet, data);
  }
  let pendingIndex;
  const discovered = new Map();
  function machineCursors() {
    return JSON.stringify(
      [...discovered.values()].map(({ run, children, mapping }) => [
        run,
        mapping.stateMachine,
        children?.map((c) => [c.id, c.definitionId, c.status, c.last]),
      ]),
    );
  }
  async function discover() {
    const slot = $("runlist") ?? $("report");
    // The run index is of the served project.
    if (!slot || g.project) return;
    if (!pendingIndex)
      pendingIndex = fetch(api + "centurion-runs.json", {
        signal,
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)
        .finally(() => {
          pendingIndex = null;
        });
    const index = await pendingIndex;
    if (signal.aborted || slot !== ($("runlist") ?? $("report"))) return;
    const sheet = sheets(g, s.diagram).find((v) => v.id === s.sheet);
    if (slot.id === "report") {
      const html =
        reportPanel(g, [
          ...runs.values(),
          ...(Array.isArray(index?.runs) ? index.runs : []),
        ]) + driftPanel(g, index?.baseline);
      if (slot.dataset.html !== html) {
        const opened = new Set(
          [...slot.querySelectorAll("details[open]")].map(
            (d) => d.dataset.group,
          ),
        );
        slot.innerHTML =
          html || '<p class="muted">No archived graph available.</p>';
        for (const d of slot.querySelectorAll("details"))
          d.open = opened.has(d.dataset.group);
        slot.dataset.html = html;
      }
      return;
    }
    if (!Array.isArray(index?.runs)) return;
    const baselineChanged =
      JSON.stringify(g.baseline) !== JSON.stringify(index.baseline);
    g.baseline = index.baseline;
    const previousIndex = sheet?.machine ? machineCursors() : "";
    const prior = discovered.get(s.run);
    discovered.clear();
    const findings = new Map();
    for (const data of index.runs) {
      try {
        const comparison = compare(g, sheet, data);
        if (sheet.machine)
          findings.set(
            data.run.id,
            comparison.findings.length
              ? [...new Set(comparison.findings.map((i) => i.issue))].join(", ")
              : comparison.live
                ? "Matches so far"
                : "Run matches",
          );
        discovered.set(data.run.id, data);
      } catch {
        continue;
      }
    }
    const latest = (sheet?.machine && runs.get(s.run)) || discovered.get(s.run);
    if (
      latest &&
      (sheet?.machine
        ? baselineChanged || previousIndex !== machineCursors()
        : !runs.has(s.run) &&
          JSON.stringify(prior) !== JSON.stringify(latest) &&
          (!sheet.derived ||
            !prior ||
            prior.run.last !== latest.run.last ||
            JSON.stringify(prior.children) !==
              JSON.stringify(latest.children) ||
            prior.run.status !== latest.run.status))
    ) {
      const content = $("content");
      const scroll = content.scrollTop;
      const opened = new Map(
        [...content.querySelectorAll("details[data-run]")].map((el) => [
          el.dataset.run,
          el.open ? el.scrollLeft : null,
        ]),
      );
      const focus = root.activeElement?.closest("details")?.dataset.run;
      renderRun(sheet, latest);
      for (const el of content.querySelectorAll("details")) {
        if (opened.has(el.dataset.run)) {
          el.open = opened.get(el.dataset.run) !== null;
          if (el.open) el.scrollLeft = opened.get(el.dataset.run);
        }
        if (focus && focus === el.dataset.run)
          el.querySelector("summary").focus({ preventScroll: true });
      }
      content.scrollTop = scroll;
    }
    const items = [...discovered.values()].map(
      ({ run, events, children = [] }) => {
        const retries = [events, ...children.map((c) => c.events)].reduce(
          (total, list) =>
            total +
            list.filter((e) => e.type === "activity.retry_scheduled").length,
          0,
        );
        return {
          id: run.id,
          title:
            (sheet.machine ? "v" + run.workflow.version + " · " : "") +
            run.status.replaceAll("_", " ") +
            " · " +
            run.id.slice(-6) +
            " · " +
            (findings.has(run.id) ? findings.get(run.id) + " · " : "") +
            (retries
              ? retries + (retries === 1 ? " retry · " : " retries · ")
              : "") +
            new Date(events[0].at).toLocaleString(),
        };
      },
    );
    const token = JSON.stringify(items);
    if (slot.dataset.items === token || slot.matches(":focus-within")) return;
    slot.dataset.items = token;
    slot.replaceChildren();
    if (items.length)
      slot.append(
        choice(
          "Centurion run",
          [{ id: "", title: "Choose a run" }, ...items],
          discovered.has(s.run) ? s.run : "",
          (id) =>
            go({ ...s, run: id || undefined, sel: -1, tab: "Details" }, true),
        ),
      );
  }
  function top() {
    const current = projected() && choices(g).find((d) => d.id === s.diagram);
    const items = [
      ["Overview", "Boxes"],
      ...(g.tree.children().length ? [["Map", "Layers"]] : []),
      ...(n ? [["Neighbors", "Waypoints"]] : []),
      ...(g.nodes.length ? [["Network", "Network"]] : []),
      ...(g.features.length ? [["Thread", "Route"]] : []),
      ["Guide", "BookOpen"],
    ];
    const heading =
      s.view === "Map"
        ? current
          ? g.name
          : g.nodes[s.focus]?.name || g.name
        : s.view === "Neighbors"
          ? g.nodes[s.focus].name
          : s.view === "Thread"
            ? g.nodes[s.feature].label
            : g.name;
    const sub =
      s.view === "Map"
        ? current
          ? s.run
            ? s.diagram === "states"
              ? s.sheet.includes("/")
                ? "Observed transitions for one Centurion event stream"
                : "Authored states compared with Centurion events"
              : s.diagram === "activity"
                ? "Sequence actions and recorded Centurion outcomes"
                : "Authored scenario compared with recorded Centurion events"
            : current.description
          : "Architecture · " +
            g.tree.children(g.nodes[s.focus]?.id).length +
            " at this level"
        : s.view === "Thread"
          ? "Feature dependencies"
          : s.view === "Neighbors"
            ? "Direct relationships"
            : s.view === "Guide"
              ? "Product documentation"
              : g.nodes.length +
                " nodes · " +
                g.edges.length +
                " relationships";
    $("head").innerHTML =
      `<div class="heading"><h1 title="${esc(heading)}">${esc(heading)}</h1>${""}${space}</div><div class=subtitle>${esc(sub)}</div><nav class=views>${items.map(([v, i]) => btn("view:" + v, v, i, active(v === s.view))).join("")}</nav>`;

    $("head")
      .querySelector(".views .active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (s.view === "Thread") {
      $("head").insertAdjacentHTML(
        "beforeend",
        '<div class="scopebar" id="scope"></div><div class="routebar" id="path"></div>',
      );
      $("scope").append(
        choice(
          "Feature",
          g.features.map((v) => ({ id: v.id, title: v.name })),
          g.nodes[s.feature].id,
          (id) => trace(g.byId.get(id).idx),
        ),
      );
    }
    if (s.view === "Map") {
      const scope = g.nodes[s.focus];
      const controls =
        (scope
          ? btn("drill:" + scope.parentIdx, "Up one level", "ArrowUp")
          : "") +
        (n && n !== scope && g.tree.children(n.id).length
          ? btn("drill:" + n.idx, "Open " + n.label, "Layers")
          : "");
      $("head").insertAdjacentHTML(
        "beforeend",
        '<div class="scopebar" id="diagram">' +
          (current ? '<span id="representation"></span>' : controls) +
          "</div>",
      );
      $("diagram").prepend(
        choice("Projection", choices(g), s.diagram || "scope", (id) => {
          const next = {
            ...s,
            diagram: id === "scope" ? undefined : id,
            focus: -1,
          };
          const options = sheets(g, id);
          const mapping = (runs.get(s.run) ?? discovered.get(s.run))?.mapping;
          const linked =
            id === "states"
              ? mapping?.stateMachine?.owner
              : mapping?.feature + "/" + mapping?.scenario;
          next.sheet = (
            (s.run && options.find((v) => v.id === linked)) ||
            (s.run && options.find((v) => v.id === s.sheet)) ||
            options.find((v) => v.node === n && !v.derived) ||
            options.find((v) => !v.derived) ||
            options.find((v) => v.id === s.sheet) ||
            options[0]
          )?.id;
          if (id === "scope" && n) {
            if (n.kind === "feature") return trace(n.idx);
            next.focus = g.tree.children(n.id).length ? n.idx : n.parentIdx;
          }
          go(next, true);
        }),
      );
      if (current && s.sheet) {
        const list = sheets(g, s.diagram);
        $("diagram").append(
          choice(
            s.sheet.includes("/") ? "Scenario" : "Owner",
            list,
            s.sheet,
            (sheet) =>
              go(
                {
                  ...s,
                  sheet,
                  run: linkedSheets(s, { sheet }) ? s.run : undefined,
                  sel: -1,
                  tab: "Details",
                },
                true,
              ),
          ),
        );
      }
      if (
        current &&
        (s.diagram === "states" ||
          s.diagram === "sequence" ||
          sheets(g, s.diagram).some((v) => v.id === s.sheet && v.derived))
      ) {
        $("diagram").insertAdjacentHTML(
          "beforeend",
          '<span id="runlist" style="display:contents"></span>' +
            btn("import-run", "Import run", "ArrowUp") +
            (s.run ? btn("clear-run", "Close comparison", "X") : "") +
            '<input hidden type="file" accept=".json,application/json" id="runfile">',
        );
        void discover();
        const input = $("runfile");
        input.onchange = async () => {
          const state = s;
          try {
            const file = input.files[0];
            if (!file) return;
            if (file.size > 8 * 1024 * 1024)
              throw Error("Select an observation under 8 MB.");
            const data = JSON.parse(await file.text());
            if (state !== s || signal.aborted) return;
            const sheet = sheets(g, s.diagram).find((v) => v.id === s.sheet);
            compare(g, sheet, data);
            runs.set(data.run.id, data);
            go({ ...s, run: data.run.id, sel: -1, tab: "Details" }, true);
          } catch (e) {
            input.value = "";
            toast(
              e instanceof SyntaxError ? "Invalid observation JSON" : e.message,
            );
          }
        };
      }
      if (current && graph?.projection) explainSelection();
    }
  }
  function explainSelection() {
    const el = $("representation");
    if (!el) return;
    if (
      ["containers", "flow", "uml"].includes(s.diagram) &&
      graph.projection.edges.length &&
      !$("diagram").querySelector('[data-act="links"]')
    ) {
      $("diagram").insertAdjacentHTML(
        "beforeend",
        btn(
          "links",
          graph.projection.edges.length +
            (s.diagram === "flow" ? " flow" : " link") +
            (graph.projection.edges.length === 1 ? "" : "s"),
          "Route",
        ),
      );
    }
    if (!n) return;
    const v = graph.projection.owner.get(n.id);
    el.textContent = !v
      ? "Selection outside this diagram"
      : v !== n
        ? "Shown in " + v.name
        : "";
  }
  function updatePath() {
    if (!$("path") || !graph?.members || !n) return;
    const feature = g.nodes[s.feature];
    const path = dependencyPath(g, feature, n, graph.members);
    $("path").innerHTML =
      n === feature
        ? ""
        : !graph.members.has(n.id)
          ? "Owning system · " + esc(n.name)
          : pathBar(path);
    $("path").scrollLeft = $("path").scrollWidth;
    if (path.length > 1) {
      $("selected").textContent += path
        .slice(1)
        .map(
          (v, i) =>
            'path[data-from="' +
            path[i].idx +
            '"][data-to="' +
            v.idx +
            '"]{stroke:var(--accent);stroke-width:3}',
        )
        .join("");
    }
    if (path.length > 1)
      $("selected").textContent += path
        .slice(0, -1)
        .map(
          (v) =>
            '.card[data-id="' +
            v.idx +
            '"]{border:2px solid var(--accent);background:var(--pale)}',
        )
        .join("");
  }
  function drill(idx) {
    go({ ...base(0), view: "Map", sel: idx, focus: idx }, true);
  }
  function trace(idx, sel = idx) {
    go(
      {
        ...s,
        view: "Thread",
        sel,
        feature: idx,
        tab: "Details",
        notice: undefined,
      },
      true,
    );
  }
  function pick(idx, focus = false) {
    const a = { ...s, sel: idx, tab: "Details", notice: undefined };
    if (focus || !graph?.nodes.some((v) => v.idx === idx)) {
      a.view = "Neighbors";
      a.focus = idx;
    }
    go(a);
  }
  async function draw(cam, scroll) {
    const id = ++drawId;
    observer?.disconnect();
    dispose?.();
    dispose = canvas = graph = viewPos = null;
    $("content").className = "";
    $("content").replaceChildren();
    highlight();
    if (!isMap(s)) {
      const home = s.view === "Overview";
      if (home) {
        $("content").className = "home";
        $("content").innerHTML = overview(g, s.notice, kindIcon);
        if ($("report")) void discover();
      }
      const el = home ? $("intent") : $("content");
      try {
        const product = await detail(g.ref);
        if (signal.aborted || id !== drawId) return;
        const text = product.text || product.intent || "No product guide.";
        if (home) el.textContent = text.split(/\n\s*\n/)[0].slice(0, 480);
        else reader(el, g.name + " / Guide", text, "Markdown");
        if (scroll != null) {
          $("content").scrollTop = scroll;
          storeCamera();
        }
      } catch {
        if (id === drawId && !signal.aborted)
          el.innerHTML = btn(
            "retry",
            "Retry product guide",
            "BookOpen",
            "border",
          );
      }
      return;
    }
    if (s.view === "Network") {
      viewPos = cam;
      $("content").textContent = "Laying out network…";
      try {
        await layoutNetwork(g);
      } catch {
        if (id === drawId && !signal.aborted)
          $("content").innerHTML = btn(
            "retry",
            "Retry network",
            "Network",
            "border",
          );
        return;
      }
      if (signal.aborted || id !== drawId) return;
    }
    if (projected()) {
      const sheet = sheets(g, s.diagram).find((v) => v.id === s.sheet);
      if (sheet) {
        $("content").className = "authored";
        if (s.run) {
          const key = s.run;
          try {
            if (!runs.has(key) && !discovered.has(key)) await discover();
            if (id !== drawId || signal.aborted) return;
            let data = runs.get(key) ?? discovered.get(key);
            if (!data) {
              $("content").textContent = "Loading run history…";
              const res = await fetch(api + "centurion-observation.json", {
                cache: "no-store",
                signal,
              });
              if (!res.ok)
                throw Error(
                  "Import the observation file again to compare this run.",
                );
              data = await res.json();
              if (id !== drawId || signal.aborted) return;
              if (data?.run?.id !== key)
                throw Error("The observation file belongs to another run.");
            }
            renderRun(sheet, data);
            if (!discovered.has(key)) runs.set(key, data);
          } catch (e) {
            if (id === drawId && !signal.aborted)
              $("content").innerHTML =
                '<p class="load-state" role="alert">' + esc(e.message) + "</p>";
          }
          return;
        }
        if (sheet.machine) return drawMachine($("content"), g, sheet);
        if (sheet.derived)
          return drawExecution($("content"), g, s.diagram, sheet);
        $("content").innerHTML = renderSheet(g, s.diagram, sheet);
        if (["states", "activity"].includes(s.diagram)) {
          const list = $("content").querySelector(".steps");
          drawBehavior(list, sheet.value, s.diagram).catch(() => {
            list.insertAdjacentHTML(
              "beforebegin",
              '<p role="status">Showing transitions as a list.</p>',
            );
          });
        }
        return;
      }
      const loadedFlows = s.diagram === "flow" && !g.flowsReady;
      if (loadedFlows) {
        viewPos = cam;
        const target = g;
        const current = () => !signal.aborted && id === drawId;
        $("content").innerHTML =
          '<div class="load-state" role="status">Reading data contracts…</div>';
        try {
          await loadContracts(target, query, current);
          if (!current()) return;
          target.flowsReady = true;
        } catch {
          if (current())
            $("content").innerHTML =
              '<div class="load-state" role="alert">Could not load all data contracts. ' +
              btn("retry", "Retry", "Activity", "border") +
              "</div>";
          return;
        }
      }
      const projection = diagram(g, s.diagram);
      if (!projection.groups.length) {
        $("content").innerHTML =
          s.diagram === "flow"
            ? '<div class="load-state">No declared data flows. Add contract inputs, outputs or explicit read or write access to a requirement.</div>'
            : '<div class="load-state">No matching nodes or relationships for this projection.</div>';
        return;
      }
      graph = lanes(
        g,
        projection.groups,
        $("content").clientWidth,
        projection.edges,
      );
      graph.projection = projection;
      if (loadedFlows && s.tab === "Details" && n) inspector();
      highlight();
      explainSelection();
    } else if (s.view === "Map" || s.view === "Thread") {
      const thread = s.view === "Thread",
        scope = g.nodes[s.focus],
        feature = g.nodes[s.feature];
      viewPos = cam;
      $("content").textContent = thread
        ? "Tracing feature…"
        : "Opening architecture…";
      try {
        const answer = thread
          ? await query("thread", feature.id)
          : scope
            ? await query("neighbours", scope.id)
            : null;
        if (id !== drawId || signal.aborted) return;
        const { groups, ids } = thread
          ? threadGroups(g, feature, answer)
          : { groups: mapGroups(g, scope, answer) };
        graph = lanes(g, groups, $("content").clientWidth);
        graph.members = ids;

        if (!graph.nodes.length) throw Error("Empty view");
        if (n && !graph.nodes.some((v) => v.idx === s.sel)) {
          return go(
            { ...s, sel: thread ? s.feature : s.focus, tab: "Details" },
            true,
            {},
          );
        }
        updatePath();
      } catch {
        if (id === drawId && !signal.aborted)
          $("content").innerHTML =
            "<div class=load-state role=alert>Could not load this view. " +
            btn("retry", "Retry", "Activity", "border") +
            "</div>";
        return;
      }
    } else graph = project(g, s);
    $("content").innerHTML =
      `<div id="surface" class="surface"></div><div class="graphhud">${tool("minus", "Minus", "Zoom out")}<button id="pct" data-act="one" title="Actual size"></button>${tool("plus", "Plus", "Zoom in")}${divider()}${tool("fit", "Scan", "Fit graph")}${n ? tool("center", "Focus", "Center selection") : ""}</div><div class=legend>${graph.nodes.length} ${graph.nodes.length === 1 ? "node" : "nodes"}</div>`;
    canvas = $("surface");
    graph.cull = true;
    graph.initial =
      cam &&
      [cam.x, cam.y, cam.zoom].every(Number.isFinite) &&
      cam.zoom >= 0.04 &&
      cam.zoom <= 3
        ? cam
        : fit();
    dispose = mount(
      canvas,
      graph,
      (p) => {
        pos(p, false);
        storeCamera();
      },
      (idx) => pick(idx),
      (fn) => {
        move = fn;
      },
      kindIcon,
    );
    if (graph.bands) paintBands(canvas, graph.bands);
    if (graph.projection) decorate(canvas, graph, s.diagram);
    markLinks(canvas, graph, g);
    pos(graph.initial);
    storeCamera();
    let cw = canvas.clientWidth,
      ch = canvas.clientHeight;
    observer = new ResizeObserver(() => {
      if (!canvas) return;
      const a = canvas.clientWidth,
        b = canvas.clientHeight;
      if (!a || !b) return;
      if (cw !== a || ch !== b) {
        if (graph.bands && columnsFor(cw) !== columnsFor(a)) {
          draw();
          return;
        }
        pos({
          ...viewPos,
          x: viewPos.x + (a - cw) / 2,
          y: viewPos.y + (b - ch) / 2,
        });
        cw = a;
        ch = b;
      }
    });
    observer.observe(canvas);
  }
  function fit() {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    function include(x, y) {
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
    }
    for (const v of graph.nodes) {
      include(v.x, v.y);
      include(v.x + w, v.y + h + (g.byId.get(v.id)?.links ? 18 : 0));
    }
    for (const band of graph.bands || []) include(band.x, band.y);
    for (const edge of graph.edges)
      for (const point of edge.points || []) include(point.x, point.y);
    const zoom = Math.max(
      0.05,
      Math.min(
        1.08,
        (canvas.clientWidth - 54) / (r - l),
        (canvas.clientHeight - 110) / (b - t),
      ),
    );
    return {
      zoom,
      x: (canvas.clientWidth - (l + r) * zoom) / 2,
      y: (canvas.clientHeight - (t + b) * zoom) / 2 - 14,
    };
  }
  function pos(p, apply = true) {
    viewPos = p;
    if (apply) move(p);
    $("pct").textContent = Math.round(p.zoom * 100) + "%";
  }
  function zoom(k) {
    const z = Math.min(3, Math.max(0.04, k)),
      x = canvas.clientWidth / 2,
      y = canvas.clientHeight / 2;
    pos({
      zoom: z,
      x: x + ((viewPos.x - x) * z) / viewPos.zoom,
      y: y + ((viewPos.y - y) * z) / viewPos.zoom,
    });
  }
  function reveal(force = false) {
    if (!n) return;
    const v = graph?.nodes.find((v) => v.idx === visibleIndex());
    if (!v) return;
    const { zoom: z, x, y } = viewPos;
    if (
      force ||
      z < 0.5 ||
      v.x * z + x < 0 ||
      (v.x + w) * z + x > canvas.clientWidth ||
      v.y * z + y < 0 ||
      (v.y + h) * z + y > canvas.clientHeight - 52
    ) {
      const k = force || z < 0.5 ? 1 : z;
      pos({
        zoom: k,
        x: canvas.clientWidth / 2 - (v.x + w / 2) * k,
        y: canvas.clientHeight / 2 - (v.y + h / 2) * k - 12,
      });
    }
  }
  function tabs() {
    return [
      "Details",
      ...(!isRecord(n) && n.kind !== "feature" ? ["Impact"] : []),
      ...(!isRecord(n) ? ["Contract"] : []),
      "Checks",
      "Notes",
      ...(n.text ? ["Document"] : []),
      "JSON",
    ];
  }
  function docFor() {
    return s.tab === "JSON"
      ? [n.label + " / query.json", JSON.stringify(n.source, null, 2), "JSON"]
      : [n.label + "/text.md", n.text, "Markdown"];
  }
  async function inspector() {
    updateChecks = null;
    const id = ++inspectId;
    if (!n) {
      $("inspect").replaceChildren();
      return;
    }
    if (!n.source) {
      $("inspect").innerHTML =
        '<div class="load-state" role="status">Loading details…</div>';
      try {
        const source = await detail(n.id);
        if (signal.aborted || id !== inspectId) return;
        n.source = source;
        n.text = source.text;
      } catch {
        if (id === inspectId && !signal.aborted)
          $("inspect").innerHTML = btn(
            "retry-detail",
            "Retry details",
            "Activity",
            "border",
          );
        return;
      }
    }
    if (!tabs().includes(s.tab)) {
      s.tab = "Details";
      nav.write(encode(g, s));
    }

    const b = workspace.inspect(n, tabs, s, kindIcon);
    if (s.tab === "Notes") return notes(b, n.id, get, !!g.project);
    if (s.tab === "Impact") {
      b.innerHTML =
        "<p class=load-state role=status>Finding dependent features…</p>";
      try {
        const result = await query("dependents", n.id);
        if (signal.aborted || id !== inspectId) return;
        b.innerHTML = impactPanel(g, n, result, kindIcon);
      } catch {
        if (id === inspectId && !signal.aborted)
          b.innerHTML = btn(
            "retry-detail",
            "Retry impact",
            "Activity",
            "border",
          );
      }
      return;
    }
    if (["JSON", "Document", "Input"].includes(s.tab))
      return reader(b, ...docFor());
    if (s.tab === "Contract" || s.tab === "Checks") {
      const target = n,
        checks = s.tab === "Checks";
      b.innerHTML = '<p role="status">Loading evaluations…</p>';
      let last = "",
        busy = false;
      updateChecks = async () => {
        if (busy) return;
        busy = true;
        try {
          const data = await query("evals", target.id);
          if (signal.aborted || id !== inspectId) return;
          const html = panel(g, target, data.evals, checks);
          if (html !== last) {
            const top = b.scrollTop;
            b.innerHTML = last = html;
            b.scrollTop = top;
          }
        } catch {
          if (id === inspectId && !signal.aborted) {
            last = "";
            b.innerHTML = btn(
              "retry-detail",
              "Retry evaluations",
              "",
              "border wide",
            );
          }
        } finally {
          busy = false;
        }
      };
      return updateChecks();
    }
    const links = (k, other, heading) => {
      const rel = g[k].get(n.id) || [];
      return rel.length
        ? label(heading + " · " + rel.length) +
            rel
              .map((e) => {
                const v = g.byId.get(e[other]);
                return row(
                  "focus:" + v.idx,
                  kindIcon(v),
                  v.label,
                  e.kind +
                    (e.uses?.length
                      ? " · " + e.uses.map((t) => t.name).join(", ")
                      : ""),
                  "rel " + v.kind,
                  icon("ChevronRight", 14),
                );
              })
              .join("")
        : "";
    };
    const kids = g.all.children(n.id);
    const rolled =
      projected() && graph?.projection
        ? graph.projection.edges
            .filter((e) => e.from === n.id || e.to === n.id)
            .flatMap((e) =>
              (e.sources || []).filter(
                (r) => r.from !== e.from || r.to !== e.to,
              ),
            )
        : [];

    b.innerHTML =
      (n.source.intent
        ? "<p class=intent>" + esc(n.source.intent) + "</p>"
        : "") +
      linkSection(n) +
      (n.diagrams
        ? authored
            .filter(
              (d) =>
                !(
                  projected() === d.id &&
                  sheets(g, d.id).find((x) => x.id === s.sheet)?.node === n
                ) && sheets(g, d.id).some((x) => x.node === n),
            )
            .map((d) => btn("sheet:" + d.id, d.title, "Layers", "border wide"))
            .join("")
        : "") +
      (graph?.projection && ["containers", "flow", "uml"].includes(s.diagram)
        ? relationships(g, graph.projection, n)
        : "") +
      (g.tree.children(n.id).length && !(s.view === "Map" && s.focus === s.sel)
        ? btn("drill:" + n.idx, "Open architecture", "Layers", "primary wide")
        : "") +
      (tabs().includes("Impact")
        ? btn("tab:Impact", "Show affected features", "Route", "border wide")
        : "") +
      (n.text
        ? btn("tab:Document", "Read document", "FileText", "border wide")
        : "") +
      (s.view !== "Neighbors" || s.focus !== s.sel
        ? btn("focus:" + n.idx, "Explore neighbors", "Focus", "primary wide")
        : "") +
      (n.kind === "feature" && (s.view !== "Thread" || n.idx !== s.feature)
        ? btn("thread:" + n.idx, "Trace feature", "Route", "border wide")
        : "") +
      field(
        "Reference",
        mono(n.short) + tool("copyid", "Copy", "Copy full node ID"),
      ) +
      (n.parentIdx >= 0
        ? field(
            "Parent",
            btn(
              "focus:" + n.parentIdx,
              g.nodes[n.parentIdx].label,
              "",
              "textlink",
            ),
          )
        : "") +
      (rolled.length && !["containers", "uml"].includes(s.diagram)
        ? label("Nested requirements · " + rolled.length) +
          rolled
            .map((e) =>
              btn(
                "focus:" + g.byId.get(e.from).idx,
                g.byId.get(e.from).name + " → " + g.byId.get(e.to).name,
                "",
                "textlink wide",
              ),
            )
            .join("")
        : "") +
      metadata(g, n) +
      (n.source.status ? field("Status", esc(n.source.status)) : "") +
      links("from", "to", "Outgoing") +
      links("to", "from", "Incoming") +
      (kids.length
        ? label("Contains · " + kids.length) +
          kids
            .map((k) =>
              row(
                "focus:" + k.idx,
                kindIcon(k),
                k.label,
                "",
                "rel " + k.kind,
                icon("ChevronRight", 14),
              ),
            )
            .join("")
        : "");
  }
  function dialog(t, html, cls = "") {
    unexpand();
    modal.className = cls;
    modal.innerHTML =
      "<div class=modhead><b>" +
      esc(t) +
      "</b>" +
      space +
      tool("close", "X", "Close dialog") +
      "</div>" +
      html;
    if (!modal.open) modal.showModal();
  }
  function bigread(name, value, type, initial) {
    dialog(name, "<div id=bigread></div>", "big");
    reader($("bigread"), name, value, type, initial);
  }
  function search() {
    workspace.search(
      dialog,
      g,
      sets,
      kindIcon,
      (d) => ({
        image: "Boxes",
        meta: "Forma",
      }),
      (v) => [v.short, v.system, v.evals.status].join(" "),
    );
  }
  function toast(t) {
    $("toast").textContent = t;
    $("toast").className = "up";
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => ($("toast").className = ""), 2000);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied");
    } catch {
      dialog("Select and copy", "<textarea readonly id=fallback></textarea>");
      $("fallback").value = text;
      $("fallback").select();
    }
  }
  function dismiss() {
    unexpand();
    if (modal.open) modal.close();
    modal.replaceChildren();
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) {
      if (e.target === modal) dismiss();
      return;
    }
    const [a, v] = b.dataset.act.split(":");
    const idx = Number(v);
    if (a === "back-project") return leave();
    if (a === "open-link") return openLink(n?.links?.[idx]);
    if (a === "link-mark") {
      // One link that can be opened is opened; else the panel says why.
      const links = g.nodes[idx].links ?? [];
      if (links.length === 1 && canOpen(links[0])) {
        pick(idx);
        return openLink(links[0]);
      }
      insHide = false;
      return pick(idx);
    }
    const docEl = b.closest(".reader"),
      doc = docs.get(docEl);
    if (a === "audit")
      return go(
        {
          ...s,
          view: "Map",
          diagram: "states",
          sheet: g.nodes[idx].id,
          run: b.dataset.root,
          sel: -1,
          focus: -1,
          tab: "Details",
        },
        true,
      );
    if (a === "report") {
      b.outerHTML = '<div id="report">Loading comparison…</div>';
      return discover();
    }
    if (a === "links" && graph?.projection)
      return dialog(
        s.diagram === "flow" ? "Declared data flows" : "Diagram links",
        '<div class="rel-list">' +
          relationships(g, graph.projection) +
          "</div>",
      );
    if (a === "child-history") {
      const history = [...$("content").querySelectorAll(".trace-events")].find(
        (el) => el.dataset.run === b.dataset.child,
      );
      if (history) {
        history.open = true;
        history.querySelector("summary").focus({ preventScroll: true });
        history.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (a === "import-run") return $("runfile").click();
    if (a === "clear-run") return go({ ...s, run: undefined }, true);
    if (a === "participant") return go({ ...s, sel: idx, tab: "Details" });
    if (a === "transition")
      return $("content").querySelectorAll(".uml-step")[idx]?.focus();
    if (a === "sheet") {
      dismiss();
      const sheet = sheets(g, v).find((x) => x.node === n);
      if (sheet)
        return go(
          { ...s, view: "Map", diagram: v, sheet: sheet.id, focus: -1 },
          true,
        );
    }
    if (a === "retry") return draw();
    if (a === "retry-detail") return inspector();
    if (a === "format") return reader(docEl, doc.name, doc.value, doc.type, v);
    if (a === "bigdoc")
      return bigread(doc.name, doc.value, doc.type, doc.initial);
    if (a === "copydoc") return copy(doc.display);
    if (a === "copyid") return copy(n.id);
    if (a === "copyrun") return copy(g.source);
    if (a === "close") return dismiss();
    if (a === "expand") {
      dialog(n.name, "<div id=expanded></div>", "expanded");
      $("expanded").append($("inspect"));
      $("inspect").querySelector("[data-act=expand]").hidden = true;
      return;
    }
    if (a === "right" && modal.contains($("inspect"))) {
      dismiss();
      return;
    }
    if (modal.contains(b) && !modal.contains($("inspect"))) dismiss();
    if (a === "switch")
      return dialog(
        "Workspace",
        links.length
          ? links
              .filter(({ href }) =>
                /^https?:$/.test(new URL(href, location.href).protocol),
              )
              .map(
                ({ href, name }) =>
                  '<a class=row href="' +
                  esc(new URL(href, location.href).href) +
                  '">' +
                  esc(name) +
                  "</a>",
              )
              .join("")
          : row("datasets", "Boxes", title(g)),
      );
    if (a === "datasets")
      return dialog(
        "Choose product",
        sets
          .map((d) =>
            row(
              "data:" + d.idx,
              "Boxes",
              d.name,
              d.nodes.length + " nodes",
              "",
              d === g ? icon("Check") : "",
            ),
          )
          .join(""),
      );
    if (a === "about")
      return dialog(
        "Backend connection",
        "<div class=about><p>" +
          esc(connection) +
          " · " +
          esc(location.host) +
          "</p><p>Updates every two seconds while browsing. After server shutdown, start forma serve again. " +
          "Forma graph hash" +
          "</p>" +
          mono(g.source) +
          btn("copyrun", "Copy identifier", "Copy", "border wide") +
          "</div>",
      );
    if (a === "shortcuts")
      return dialog(
        "Keyboard shortcuts",
        "<div class=about>" +
          field("Search", "⌘ / Ctrl K") +
          field("Previous or next item", "↑ / ↓") +
          field("Fit graph", "F") +
          field("Toggle inspector", "I") +
          field("Close", "Esc") +
          "</div>",
      );
    if (a === "queue") return queue(g, dialog, modal, get);
    if (a === "search") return search();
    if (a === "left") {
      navHide = !navHide;
      if (host.clientWidth < 720 && !navHide) insHide = true;
      panels();
      return header();
    }
    if (a === "right") {
      insHide = !insHide;
      if (compact && !insHide) navHide = true;
      panels();
      return header();
    }
    if (a === "back" || a === "next") {
      return nav.go(a === "back" ? -1 : 1);
    }
    if (a === "toggle") {
      const key = g.nodes[idx].id;
      if (openGroups.has(key)) openGroups.delete(key);
      else openGroups.add(key);
      nav.flush();
      sidebar();
      root
        .querySelector('[data-act="toggle:' + idx + '"]')
        ?.focus({ preventScroll: true });
      return;
    }
    if (a === "data") {
      go(base(idx), true);
      if (compact) {
        navHide = true;
        panels();
      }
      return;
    }
    if (a === "drill") {
      dismiss();
      return drill(idx);
    }
    if (a === "checks") {
      dismiss();
      return go(
        { ...s, view: "Neighbors", sel: idx, focus: idx, tab: "Checks" },
        true,
      );
    }
    if (a === "trace") {
      dismiss();
      return trace(idx, s.sel);
    }
    if (a === "jump") return pick(Number(v.split(",")[1]), true);
    if (a === "tab") {
      go({ ...s, tab: v });
      return;
    }
    if (a === "view") {
      dismiss();
      if (v === "Overview" || v === "Guide")
        return go({ ...base(0), view: v }, true);
      if (v === "Map") {
        if (s.view === "Map") return;
        if (!n || isRecord(n)) return drill(-1);
        if (n.kind === "feature")
          return go(
            { ...s, view: "Map", diagram: "dependencies", focus: -1 },
            true,
          );
        return go(
          {
            ...s,
            view: "Map",
            diagram: undefined,
            focus: g.tree.children(n.id).length ? n.idx : n.parentIdx,
          },
          true,
        );
      }
      const q = { ...s, diagram: undefined, view: v, notice: undefined };
      if (v === "Network" && !n) q.sel = base(0).sel;
      if (v === "Neighbors") q.focus = s.sel;
      if (v === "Thread") {
        q.sel = n?.kind === "feature" ? n.idx : s.feature;
        q.feature = q.sel;
        q.tab = "Details";
      }
      return go(q, true);
    }
    if (a === "thread") {
      dismiss();
      return trace(idx);
    }
    if (a === "focus" || a === "pick") {
      dismiss();
      return pick(idx, a === "focus");
    }
    if (a === "plus" || a === "minus")
      zoom(viewPos.zoom * (a === "plus" ? 1.3 : 1 / 1.3));
    if (a === "fit") pos(fit());
    if (a === "one") zoom(1);
    if (a === "center") reveal(true);
    if (["center", "plus", "minus", "fit", "one"].includes(a)) storeCamera();
  });
  function unexpand() {
    if (modal.contains($("inspect"))) {
      app.append($("inspect"));
      $("inspect").querySelector("[data-act=expand]").hidden = false;
    }
  }
  modal.addEventListener("close", () => {
    if (!modal.open) {
      unexpand();
      modal.replaceChildren();
    }
  });
  modal.addEventListener("cancel", unexpand);
  const keyTarget = standalone ? window : root;
  keyTarget.addEventListener(
    "keydown",
    (e) => {
      if (!s) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        unexpand();
        return search();
      }
      if (
        modal.open ||
        e.composedPath()[0].matches?.("input,textarea,select") ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.key === "Escape") {
        if (compact) navHide = true;
        if (host.clientWidth < 720) insHide = true;
        panels();
      }
      if (e.key === "f" && canvas) {
        pos(fit());
        storeCamera();
      }
      if (e.key === "i" && n) {
        insHide = !insHide;
        panels();
      }
      if (["ArrowDown", "ArrowUp"].includes(e.key) && canvas) {
        e.preventDefault();
        const ns = graph.nodes;
        pick(
          ns[
            (ns.findIndex((v) => v.idx === visibleIndex()) +
              (e.key === "ArrowDown" ? 1 : -1) +
              ns.length) %
              ns.length
          ].idx,
        );
      }
    },
    { signal },
  );
  const resize = new ResizeObserver(() => {
    if (
      compact !== host.clientWidth < 920 ||
      mobile !== host.clientWidth < 720
    ) {
      mobile = host.clientWidth < 720;
      compact = host.clientWidth < 920;
      navHide = compact;
      insHide = mobile;
      panels();
      if (s) header();
    }
  });
  resize.observe(host);
  let connection = "Connecting";
  function status(message) {
    connection = message;
    const b = root.querySelector(".connection");
    if (b) {
      b.innerHTML = icon("Activity") + esc(message);
      b.classList.toggle("stale", message !== "Live");
    } else $("foot").textContent = message;
  }
  // Only browser interaction extends the polling window. Network traffic
  // and evidence updates must never keep an unattended session alive.
  let paused = false, away = false, reading = false, quiet;
  function pause() {
    paused = true;
    clearTimeout(timer);
    clearTimeout(quiet);
    status("Paused · interact to resume");
  }
  function resume() {
    if (away || document.hidden || signal.aborted) return;
    clearTimeout(quiet);
    quiet = setTimeout(pause, 5000);
    if (!paused) return;
    paused = false;
    if (!reading) refresh();
  }
  for (const type of ["keydown", "pointerdown", "pointermove", "wheel", "touchmove", "click", "popstate"])
    window.addEventListener(type, (event) => {
      if (event.isTrusted) resume();
    }, { capture: true, passive: true, signal });
  window.addEventListener("focus", resume, { signal });
  window.addEventListener("pagehide", () => { away = true; pause(); }, { signal });
  window.addEventListener("pageshow", () => { away = false; resume(); }, { signal });
  document.addEventListener("visibilitychange", () => document.hidden ? pause() : resume(), { signal });
  async function refresh() {
    if (reading || signal.aborted || (paused && !pending)) return;
    reading = true;
    refused = false;
    const at = scope,
      asked = turn;
    try {
      if (modal.open) {
        if (s) status("Paused");
        return;
      }
      void discover();
      const result = await load(g);
      if (signal.aborted || asked !== turn) return;
      diagnostics.hidden = true;
      app.inert = false;
      if (modal.open) {
        status("Paused");
        return;
      }
      if (!result) {
        updateChecks?.();
        status("Live");
        return;
      }
      if (result.nodes) {
        for (const item of result.nodes) {
          const v = g.byId.get(item.id);
          v.evals = item.evals;
          v.inside = item.inside;
          v.flagged = item.flagged;
          v.links = item.links;
        }
        g.summary = result.summary;
        health.textContent = healthStyles(g.nodes);
        updateChecks?.();
        if (canvas) markLinks(canvas, graph, g);
        if (s.view === "Overview") {
          const scroll = $("content").scrollTop;
          draw();
          $("content").scrollTop = scroll;
        } else if (n && s.tab === "Details") inspector();
      } else {
        const url = s ? encode(g, s) : null,
          previous = s ? snapshot() : null;
        ingest(result.data);
        g = sets[0];
        g.project = at;
        if (!at) served = g.ref;
        health.textContent = healthStyles(g.nodes);
        g.all = hierarchy(g.nodes);
        g.tree = hierarchy(
          g.nodes.filter((v) => !isRecord(v) && v.kind !== "feature"),
        );
        g.records = g.nodes.filter(isRecord);
        if (!nav)
          nav = createNavigation(workspace, {
            key: standalone ? "forma:v1:" + api : undefined,
            snapshot,
            restore: visit,
          });
        const next = pending;
        pending = undefined;
        visit(
          next?.url ?? url ?? nav.initial,
          next ? next.value : (previous ?? nav.value),
        );
        // Keyboard focus was on a button that is gone.
        if (next?.focus)
          (g.project ? linkbar.querySelector("button") : host).focus({
            preventScroll: true,
          });
      }
      status("Live");
    } catch (error) {
      if (signal.aborted || asked !== turn) return;
      if (!refused && (scope || pending || (!s && diagnostics.hidden)))
        refusal({ error: error.message });
      status(s ? "Stale · retrying" : "Offline · retrying");
    } finally {
      reading = false;
      if (!signal.aborted) {
        if (pending && asked !== turn) timer = setTimeout(refresh, 0);
        else if (paused || document.hidden) pause();
        else timer = setTimeout(refresh, 2000);
      }
    }
  }
  status(connection);
  if (document.hidden) pause();
  else {
    resume();
    refresh();
  }
  return () => {
    clearTimeout(timer);
    clearTimeout(quiet);
    clearTimeout(toast.timer);
    nav?.flush();
    resize.disconnect();
    observer?.disconnect();
    dispose?.();
    workspace.destroy();
  };
}
if (document.currentScript?.hasAttribute("data-standalone"))
  mountApp(document.getElementById("host"), {
    standalone: true,
    links: JSON.parse(document.currentScript.dataset.links || "[]"),
  });
