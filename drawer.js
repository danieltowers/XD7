// The library page's Edit drawer, in three tabs. Operators, the one it opens
// on: a picture of the algorithm as edited (algorithm-diagram.js), a row for
// each of the voice's controls (parameter-change.js, CONTROLS: algorithm and
// feedback), then a card for each operator, 1 to 6 (OPERATORS), headed with
// its number, marked as in the picture, and whether it is a carrier or a
// modulator in that algorithm, holding its frequency slider with a radio
// group choosing the slider's setting and its output level slider.
// Envelopes: a card for each operator, headed the same way, holding its
// EG's graph. Voice: the key mode, the unison detune depth and the pitch
// EG's graph. Each control is over the voice last sent as edited. The tab
// chosen is kept while the page is open. Its name line, Close, Reset and
// the tabs stay in view while the controls scroll. A
// move to a new position goes to the targets that are on as the parameter
// changes it writes; the status line speaks only when one fails, and the
// parameters it wrote then go back to what the instruments last received.
// Reset, on once something has been edited, sends the voice again. Its edit
// state is edit.js's; the settings are its own. It lives in the dock
// with the step bar, and the room the list leaves below follows the dock's
// height. The page provides elements with these ids:
//
//   dock                          the bar along the bottom, the drawer in it
//   edit                          the step bar's button that opens and closes it
//   drawer, drawer-title          the drawer and the voice's name and slot
//   drawer-tabs                   the tabs' box, in its head
//   drawer-note, drawer-controls  why its controls are off, and their box
//   close-drawer, reset           its two buttons, in its head with the title
//   status                        the status line, which a wide screen's pane starts below
//
// In the browser's history the drawer is an entry of its own over the view
// on screen, the same view with drawer set, so the back gesture closes it
// (DrawerHistory). A replace of the view keeps it open (shuffle, a filter);
// going to another view leaves it behind, and coming back to its entry opens
// it again.

import {
  CONTROLS, FREQUENCY_SETTINGS, KEY_MODE, KEY_MODES, OPERATORS, PITCH_EG, UNISON_DETUNE, algorithmIndex,
  frequencyControl, isUnison, levelControl, operatorEg, operatorRole,
} from "./parameter-change.js";
import { GRAPH_HEIGHT, GRAPH_WIDTH, dragged, egShape, levelY } from "./eg-graph.js";
import { UNSENDABLE } from "./library.js";
import { algorithmSvg } from "./algorithm-diagram.js";

const $ = (id) => document.getElementById(id);

// An SVG element with attrs, appended to parent when one is given.
function svg(tag, attrs = {}, parent = null) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
  parent?.append(element);
  return element;
}

// How near a node a touch on an EG graph must start to pick it, in the
// graph's units.
const PICK_WITHIN = 22;

function visuallyHidden(text) {
  const span = document.createElement("span");
  span.className = "visually-hidden";
  span.textContent = text;
  return span;
}

// The drawer's history entries, over a history (the browser's) whose entries
// are { view, depth, ... }, depth counting from the first. Closing it, by
// Close or by the back gesture, leaves the history as if it had been opened
// over the view now under it, even when a replace changed that view while it
// was open: the entry beneath it then takes that view. The page tells it
// when it shows the current entry (shown) and when the history moved (popped).
export class DrawerHistory {
  constructor(history) {
    this.history = history;
    this.over = null; // the drawer's entry as last shown, while open
  }

  get isOpen() {
    return !!this.history.state?.drawer;
  }

  // Open over the view on screen.
  open() {
    const state = this.history.state;
    this.history.pushState({ ...state, depth: (state?.depth ?? 0) + 1, drawer: true }, "");
  }

  // Back to the entry beneath (popped then gives it the view on screen); an
  // entry with none beneath, as a reload leaves, is closed where it is.
  close() {
    const state = this.history.state;
    if (!state?.drawer) return;
    if (state.depth > 0) {
      this.history.back();
    } else {
      const { drawer: _, ...rest } = state;
      this.history.replaceState(rest, "");
    }
  }

  // The page shows the current entry.
  shown() {
    const state = this.history.state;
    this.over = state?.drawer ? state : null;
  }

  // The history moved (popstate). When it left the drawer's entry for the one
  // beneath, that entry takes the view that was under the drawer, so the
  // page stays on it.
  popped() {
    const state = this.history.state;
    if (this.over && state?.depth === this.over.depth - 1) {
      this.history.replaceState({ ...state, view: this.over.view }, "");
    }
  }
}

// What the drawer says when its controls are off.
const DRAWER_NOTES = {
  none: "Nothing sent yet: send a voice to edit it.",
  unsendable: `This voice cannot be sent (${UNSENDABLE}), so it cannot be edited.`,
  sending: "Sending. The controls come on once the voice is out.",
  failed: "Not sent, so the controls are off. The status line says why.",
  sent: "",
};

// The drawer for edit (edit.js), sending its changes through controls
// (controls.js); reset sends the voice last sent again. Returns { show,
// popped }: show draws the drawer and the Edit button as the history and
// the edit now stand, and popped is for the page's popstate listener, before
// it decides what to draw.
export function createDrawer({ edit, controls, reset }) {
  const place = new DrawerHistory(history);

  function open() {
    if (place.isOpen || !edit.canOpen) return;
    place.open();
    show();
    const first = rows.find((row) => !row.input.disabled && panels[tab].contains(row.input));
    (first ? first.input : tabKeys[tab]).focus();
  }

  function close() {
    if (!place.isOpen) return;
    place.close();
    show();
    $("edit").focus();
  }

  $("edit").addEventListener("click", () => (place.isOpen ? close() : open()));
  $("close-drawer").addEventListener("click", close);
  $("drawer").addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });

  // Each operator's frequency setting: coarse when the app opens, kept while
  // it is open (across sends and closing the drawer), never stored.
  const settings = new Map(OPERATORS.map((n) => [n, "coarse"]));

  // Move a control to position: the edit takes it, and when that is a move
  // to send it goes to the targets; the drawer is drawn again either way.
  function moveTo(control, position) {
    const move = edit.set(control, position);
    if (move) {
      controls.change(move.writes, `${control.name} ${edit.label(control)}`).then((sent) => {
        edit.settleMove(move, sent);
        show();
      });
    }
    show();
  }

  // A slider row over the control controlNow() gives (it may change, as an
  // operator's setting does), named by name: its text, and any part only a
  // screen reader needs. off, when given, says whether the slider is off
  // for the voice as edited although the controls may send.
  function sliderRow(controlNow, name, hidden = "", off = () => false) {
    const row = document.createElement("div");
    row.className = "row control";
    const input = document.createElement("input");
    input.type = "range";
    input.step = 1;
    input.id = `control-${controlNow().id}`;
    const label = document.createElement("label");
    label.htmlFor = input.id;
    if (hidden) label.append(visuallyHidden(hidden));
    label.append(name);
    const output = document.createElement("output");
    output.htmlFor = input.id;
    row.append(label, input, output);
    input.addEventListener("input", () => moveTo(controlNow(), Number(input.value)));
    rows.push({ controlNow, input, output, off });
    return row;
  }

  // The key mode: a radio group of the DX7II's four, over KEY_MODE.
  // Choosing one sends it.
  function keyModeRow() {
    const row = document.createElement("div");
    row.className = "row control";
    const name = document.createElement("span");
    name.id = "key-mode-name";
    name.textContent = KEY_MODE.name;
    const group = document.createElement("fieldset");
    group.className = "key-mode";
    group.setAttribute("aria-labelledby", name.id);
    KEY_MODES.forEach((mode, position) => {
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "key-mode";
      radio.id = `key-mode-${position}`;
      radio.addEventListener("change", () => moveTo(KEY_MODE, position));
      const label = document.createElement("label");
      label.htmlFor = radio.id;
      label.textContent = mode;
      group.append(radio, label);
      keyModes.push(radio);
    });
    row.append(name, group);
    return row;
  }

  // An EG graph (eg-graph.js) over an envelope generator's eight controls,
  // eg (parameter-change.js, operatorEg and PITCH_EG): the envelope as a
  // line with a node for each stage. One stage is picked, by a touch that
  // starts near its node or by its key under the graph, which shows its
  // rate and level; a drag anywhere on the graph then moves it, sideways
  // its rate (right is slower) and up or down its level, so the finger need
  // not cover the node, and the - and + keys move either one step. centre
  // draws the pitch EG's line at level 50, no pitch change. The keys show
  // only while the setting is on (controls.js, showEgKeys); without them
  // the head still names the picked stage's rate and level. The picture is
  // hidden from a screen reader, which has the keys when they show.
  function egGraph(eg, { centre = false } = {}) {
    let picked = 0;
    const box = document.createElement("div");
    box.className = "eg";
    const head = document.createElement("div");
    head.className = "eg-head";
    const name = document.createElement("span");
    name.textContent = eg.name;
    const now = document.createElement("output");
    head.append(name, now);

    const picture = svg("svg", { class: "eg-graph", viewBox: `0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`, "aria-hidden": "true" });
    svg("line", { class: "eg-guide", x1: 0, x2: GRAPH_WIDTH, y1: levelY(0), y2: levelY(0) }, picture);
    if (centre) {
      svg("line", { class: "eg-guide", x1: 0, x2: GRAPH_WIDTH, y1: levelY(50), y2: levelY(50) }, picture);
      svg("text", { x: GRAPH_WIDTH - 8, y: levelY(50) - 4, "text-anchor": "end" }, picture).textContent = "50, no pitch change";
    }
    const keyOff = svg("line", { class: "eg-key-off", y1: levelY(99), y2: levelY(0) }, picture);
    const keyOffName = svg("text", { y: GRAPH_HEIGHT - 10, "text-anchor": "middle" }, picture);
    keyOffName.textContent = "key off";
    const line = svg("polyline", { class: "eg-line" }, picture);
    const nodes = eg.rates.map((_, i) => {
      const node = svg("g", { class: "eg-node" }, picture);
      svg("circle", { r: 6.5 }, node);
      svg("text", { y: -11, "text-anchor": "middle" }, node).textContent = i + 1;
      return node;
    });

    const stages = document.createElement("div");
    stages.className = "eg-stages";
    const keys = eg.rates.map((_, i) => {
      const key = document.createElement("button");
      key.type = "button";
      key.addEventListener("click", () => {
        picked = i;
        draw();
      });
      stages.append(key);
      return key;
    });

    const nudges = document.createElement("div");
    nudges.className = "eg-nudges";
    const steps = [];
    for (const [kind, of] of [["rate", eg.rates], ["level", eg.levels]]) {
      const text = document.createElement("span");
      text.textContent = kind;
      nudges.append(text);
      for (const by of [-1, 1]) {
        const key = document.createElement("button");
        key.type = "button";
        key.className = "secondary nudge";
        key.textContent = by < 0 ? "−" : "+";
        key.addEventListener("click", () => moveTo(of[picked], edit.position(of[picked]) + by));
        nudges.append(key);
        steps.push({ key, kind, of, by });
      }
    }

    const positions = (of) => of.map((control) => edit.position(control));

    function draw() {
      const rates = positions(eg.rates);
      const levels = positions(eg.levels);
      const shape = egShape(rates, levels);
      line.setAttribute("points", shape.line.map((point) => point.join(",")).join(" "));
      keyOff.setAttribute("x1", shape.keyOff);
      keyOff.setAttribute("x2", shape.keyOff);
      keyOffName.setAttribute("x", shape.keyOff);
      box.toggleAttribute("data-off", !edit.ready);
      nodes.forEach((node, i) => {
        node.setAttribute("transform", `translate(${shape.nodes[i].x} ${shape.nodes[i].y})`);
        node.classList.toggle("picked", i === picked);
        keys[i].replaceChildren(`R${i + 1} ${rates[i]}`, document.createElement("br"), `L${i + 1} ${levels[i]}`);
        keys[i].setAttribute("aria-label", `${eg.name} stage ${i + 1}: rate ${rates[i]}, level ${levels[i]}`);
        keys[i].setAttribute("aria-pressed", String(i === picked));
      });
      for (const { key, kind, of, by } of steps) {
        const to = edit.position(of[picked]) + by;
        const { min, max } = edit.span(of[picked]);
        key.disabled = !edit.ready || to < min || to > max;
        key.setAttribute("aria-label", `${eg.name} ${kind} ${picked + 1} ${by < 0 ? "down" : "up"} one`);
      }
      now.textContent = `R${picked + 1} ${rates[picked]} · L${picked + 1} ${levels[picked]}`;
    }

    // A drag moves the picked stage by how far the finger has gone from
    // where it came down, not to where it is.
    picture.addEventListener("pointerdown", (down) => {
      if (!edit.ready) return;
      const box = picture.getBoundingClientRect();
      const scale = GRAPH_WIDTH / box.width;
      const x = (down.clientX - box.left) * scale;
      const y = (down.clientY - box.top) * scale;
      const far = (node) => Math.hypot(node.x - x, node.y - y);
      const shape = egShape(positions(eg.rates), positions(eg.levels));
      const near = shape.nodes.map((node, i) => i).filter((i) => far(shape.nodes[i]) <= PICK_WITHIN);
      if (near.length > 0 && !near.includes(picked)) {
        picked = near.reduce((a, b) => (far(shape.nodes[b]) < far(shape.nodes[a]) ? b : a));
      }
      const stage = picked;
      const rate = edit.position(eg.rates[stage]);
      const level = edit.position(eg.levels[stage]);
      down.preventDefault();
      picture.setPointerCapture(down.pointerId);
      const move = (e) => {
        const to = dragged(rate, level, (e.clientX - down.clientX) * scale, (e.clientY - down.clientY) * scale);
        moveTo(eg.rates[stage], to.rate);
        moveTo(eg.levels[stage], to.level);
      };
      const end = () => {
        picture.removeEventListener("pointermove", move);
        picture.removeEventListener("pointerup", end);
        picture.removeEventListener("pointercancel", end);
      };
      picture.addEventListener("pointermove", move);
      picture.addEventListener("pointerup", end);
      picture.addEventListener("pointercancel", end);
      draw();
    });

    box.append(head, picture, stages, nudges);
    graphs.push(draw);
    return box;
  }

  // An operator's frequency settings, one radio group per operator. Choosing
  // one sends nothing: the slider moves to where the operator's values sit
  // on it.
  function settingGroup(n) {
    const group = document.createElement("fieldset");
    group.className = "frequency-setting";
    const legend = document.createElement("legend");
    legend.className = "visually-hidden";
    legend.textContent = `Operator ${n} frequency steps`;
    group.append(legend);
    for (const setting of FREQUENCY_SETTINGS) {
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = `operator-${n}-setting`;
      radio.id = `operator-${n}-${setting}`;
      radio.value = setting;
      radio.checked = settings.get(n) === setting;
      radio.addEventListener("change", () => {
        settings.set(n, setting);
        show();
      });
      const label = document.createElement("label");
      label.htmlFor = radio.id;
      label.textContent = setting;
      group.append(radio, label);
    }
    return group;
  }

  // An operator's card, empty but for its heading: its number, marked as in
  // the picture, and its role in the algorithm as edited (both drawn by
  // show). id names the heading.
  function operatorCard(n, id) {
    const block = document.createElement("section");
    block.className = "operator";
    block.setAttribute("aria-labelledby", id);
    const head = document.createElement("h3");
    head.id = id;
    const mark = document.createElement("span");
    mark.className = "operator-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = n;
    const role = document.createElement("span");
    role.className = "operator-role";
    head.append(mark, `Operator ${n} `, role);
    heads.push({ n, block, role });
    block.append(head);
    return block;
  }

  // An operator's card on the Operators tab: its frequency slider and
  // settings, then its output level slider.
  function operatorBlock(n) {
    const block = operatorCard(n, `operator-${n}-name`);
    const frequency = sliderRow(() => frequencyControl(n, settings.get(n)), "frequency", `Operator ${n} `);
    frequency.append(settingGroup(n));
    const level = levelControl(n);
    block.append(frequency, sliderRow(() => level, "output level", `Operator ${n} `));
    return block;
  }

  // An operator's card on the Envelopes tab: its EG's graph.
  function envelopeBlock(n) {
    const block = operatorCard(n, `envelope-${n}-name`);
    block.append(egGraph(operatorEg(n)));
    return block;
  }

  // Algorithm and feedback, above the operators: each with - and + keys
  // beside its slider, which move it one step as the DX7's data entry keys
  // do, so an exact algorithm is one tap away.
  function voiceControls() {
    const group = document.createElement("div");
    group.className = "voice-controls";
    group.append(...CONTROLS.map((control) => nudged(sliderRow(() => control, control.name), control.name)));
    return group;
  }

  // The Voice tab: the key mode, the unison detune depth, which is off
  // unless the key mode is a unison one, and the pitch EG's graph.
  function voiceSettings() {
    const group = document.createElement("div");
    group.className = "voice-controls";
    group.append(
      keyModeRow(),
      sliderRow(() => UNISON_DETUNE, UNISON_DETUNE.name, "", () => !isUnison(edit.voice)),
      egGraph(PITCH_EG, { centre: true }),
    );
    return group;
  }

  function nudged(row, name) {
    row.classList.add("nudged");
    const entry = rows.at(-1);
    const input = row.querySelector("input");
    entry.nudges = [-1, 1].map((by) => {
      const key = document.createElement("button");
      key.type = "button";
      key.className = "secondary nudge";
      key.textContent = by < 0 ? "−" : "+";
      key.setAttribute("aria-label", `${name} ${by < 0 ? "down" : "up"} one`);
      key.addEventListener("click", () => {
        input.value = String(Number(input.value) + by);
        input.dispatchEvent(new Event("input"));
      });
      return { key, by };
    });
    row.append(...entry.nudges.map(({ key }) => key));
    return row;
  }

  function operatorBlocks(block) {
    const group = document.createElement("div");
    group.className = "operators";
    group.append(...OPERATORS.map(block));
    return group;
  }

  // The tabs: a key each in the drawer's head and a panel each in its body,
  // one panel showing. Left and right move along the keys, as on any tab
  // list. Choosing one starts its panel from the top.
  function buildTabs(contents) {
    $("drawer-tabs").setAttribute("role", "tablist");
    contents.forEach(([name, ...parts], i) => {
      const key = document.createElement("button");
      key.type = "button";
      key.id = `drawer-tab-${i}`;
      key.textContent = name;
      key.setAttribute("role", "tab");
      key.setAttribute("aria-controls", `drawer-panel-${i}`);
      key.addEventListener("click", () => choose(i));
      key.addEventListener("keydown", (e) => {
        const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        choose((i + by + contents.length) % contents.length);
        tabKeys[tab].focus();
      });
      const panel = document.createElement("div");
      panel.className = "drawer-panel";
      panel.id = `drawer-panel-${i}`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", key.id);
      panel.append(...parts);
      tabKeys.push(key);
      panels.push(panel);
    });
    $("drawer-tabs").replaceChildren(...tabKeys);
    $("drawer-controls").replaceChildren(...panels);
  }

  function choose(i) {
    tab = i;
    show();
    $("drawer-controls").parentElement.scrollTop = 0;
  }

  const rows = [];
  const heads = [];
  const keyModes = []; // the key mode's radios, in KEY_MODES' order
  const graphs = []; // each EG graph's draw
  // The algorithm's picture, redrawn only when the algorithm changes.
  const picture = document.createElement("div");
  picture.className = "algorithm-picture";
  let pictured = null;
  let tab = 0; // the tab showing, kept while the page is open
  const tabKeys = [];
  const panels = [];
  buildTabs([
    ["Operators", picture, voiceControls(), operatorBlocks(operatorBlock)],
    ["Envelopes", operatorBlocks(envelopeBlock)],
    ["Voice", voiceSettings()],
  ]);

  $("reset").addEventListener("click", () => {
    if (!edit.edited) return;
    $("close-drawer").focus(); // Reset turns itself off as the send starts
    reset();
  });

  function show() {
    place.shown();
    const open = place.isOpen;
    $("edit").disabled = !edit.canOpen;
    $("edit").setAttribute("aria-expanded", String(open));
    $("drawer").hidden = !open;
    if (!open) return;
    $("drawer-title").textContent = edit.name ?? "No voice";
    const note = DRAWER_NOTES[edit.status];
    $("drawer-note").textContent = note;
    $("drawer-note").hidden = !note;
    $("drawer-controls").hidden = !edit.canOpen;
    $("drawer-tabs").hidden = !edit.canOpen;
    if (edit.canOpen) {
      tabKeys.forEach((key, i) => {
        key.setAttribute("aria-selected", String(i === tab));
        key.tabIndex = i === tab ? 0 : -1;
        panels[i].hidden = i !== tab;
      });
      for (const row of rows) showControl(row);
      keyModes.forEach((radio, position) => {
        radio.checked = edit.position(KEY_MODE) === position;
        radio.disabled = !edit.ready;
      });
      for (const draw of graphs) draw();
      const voice = edit.voice;
      const algorithm = algorithmIndex(voice);
      if (algorithm !== pictured) {
        picture.innerHTML = algorithmSvg(algorithm);
        pictured = algorithm;
      }
      for (const { n, block, role } of heads) {
        const now = operatorRole(n, voice);
        role.textContent = now;
        block.classList.toggle("carrier", now === "carrier");
        block.classList.toggle("modulator", now === "modulator");
      }
    }
    $("reset").disabled = !edit.edited;
  }

  // Every control is drawn from the voice as edited, so one that reads a
  // parameter another control wrote is always current.
  function showControl({ controlNow, input, output, off, nudges = [] }) {
    const control = controlNow();
    const { min, max } = edit.span(control);
    input.min = min;
    input.max = max;
    input.value = edit.position(control);
    input.disabled = !edit.ready || off();
    for (const { key, by } of nudges) {
      const to = Number(input.value) + by;
      key.disabled = !edit.ready || to < min || to > max;
    }
    const label = edit.label(control);
    output.textContent = label;
    input.setAttribute("aria-valuetext", label);
  }

  // The room the list leaves below for the dock follows its height.
  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--dock-height", `${$("dock").offsetHeight}px`);
  }).observe($("dock"));

  // On a wide screen the drawer is a pane from the status line's foot down
  // (style.css), and that foot moves as the page scrolls until the sticky
  // line reaches the top, and when the line or the page changes size.
  function followStatus() {
    const foot = Math.max(0, $("status").getBoundingClientRect().bottom);
    document.documentElement.style.setProperty("--status-foot", `${foot}px`);
  }
  window.addEventListener("scroll", followStatus, { passive: true });
  window.addEventListener("resize", followStatus);
  new ResizeObserver(followStatus).observe($("status"));

  return { show, popped: () => place.popped() };
}
