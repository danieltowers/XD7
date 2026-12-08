// The controls every sending page shares: the status line, the MIDI port and
// its chooser, the target toggles and addresses, the pause, a send that
// reports on the status line, and a parameter change that reports only when
// it fails. A page provides elements with these ids:
//
//   status                      the status line, the panel's LCD: each line cut
//                               to one with an ellipsis (style.css) until a tap
//                               or Enter opens it in full, and again closes it
//   port-line, result-line      the two lines of the status line
//   output-row, output          the chooser row (shown with two or more outputs)
//   retry                       Retry, in the status line: ask for MIDI again,
//                               shown when MIDI was refused
//   targets, pause              the target rows' box and the pause input
//   eg-keys                     the checkbox showing the EG graphs' keys
//                               (the library page only)
//
// The settings themselves live in settings.js, the messages in send.js.

import { TARGETS, loadSettings, normalise, saveSettings, targetsOn } from "./settings.js";
import { CHANGE_PAUSE_MS, ChangeRefused, planChange } from "./parameter-change.js";
import {
  SendError, chooseOutput, describePlan, dropWaitingChange, noOutputMessage, openMidi, outputsOf, sendMove,
  sendVoice,
} from "./send.js";

const $ = (id) => document.getElementById(id);

export function createControls() {
  let settings = loadSettings();
  let access = null;
  let output = null;
  let warnedStorage = false;

  // The status line opens to show its messages in full, and closes again. A
  // screen reader reads them in full either way: the cut is only drawn.
  const status = $("status");
  status.tabIndex = 0;
  // Retry, a key of its own inside the line, neither opens nor closes it.
  const openOrClose = () => status.classList.toggle("open");
  status.addEventListener("click", (event) => {
    if (!event.target.closest("button")) openOrClose();
  });
  status.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target.closest("button")) return;
    event.preventDefault();
    openOrClose();
  });

  function showPort(text, isError = false) {
    $("port-line").textContent = text;
    $("port-line").classList.toggle("error", isError);
  }

  function showResult(text, isError = false) {
    $("result-line").textContent = text;
    $("result-line").classList.toggle("error", isError);
  }

  // Saving keeps only valid values; when storage is blocked, what is on
  // screen lasts until the page closes.
  function remember() {
    settings = normalise(settings);
    if (!saveSettings(settings) && !warnedStorage) {
      warnedStorage = true;
      showResult("This browser blocks storage, so your settings last only until you close the page.", true);
    }
  }

  function renderTargets() {
    const box = $("targets");
    box.replaceChildren();
    for (const t of TARGETS) {
      const row = document.createElement("div");
      row.className = "row target";
      const on = document.createElement("input");
      on.type = "checkbox";
      on.id = `on-${t.id}`;
      on.checked = settings.targets[t.id].on;
      const name = document.createElement("label");
      name.htmlFor = on.id;
      name.textContent = t.label;
      const addressLabel = document.createElement("label");
      addressLabel.htmlFor = `address-${t.id}`;
      addressLabel.textContent = t.addressLabel;
      addressLabel.className = "address-label";
      const address = document.createElement("input");
      address.type = "number";
      address.inputMode = "numeric";
      address.id = `address-${t.id}`;
      address.min = 1;
      address.max = 16;
      address.value = settings.targets[t.id].address;
      on.addEventListener("change", () => {
        settings.targets[t.id].on = on.checked;
        remember();
      });
      address.addEventListener("change", () => {
        settings.targets[t.id].address = Number(address.value);
        remember();
        address.value = settings.targets[t.id].address;
      });
      row.append(on, name, addressLabel, address);
      box.append(row);
    }
    $("pause").value = settings.pauseMs;
    showEgKeys();
  }

  // The EG graphs' keys (drawer.js) show only while the setting is on; the
  // stylesheet hides them unless the body says so. Only the library page has
  // the setting's checkbox.
  function showEgKeys() {
    document.body.toggleAttribute("data-eg-keys", settings.egKeys);
    if ($("eg-keys")) $("eg-keys").checked = settings.egKeys;
  }

  $("eg-keys")?.addEventListener("change", () => {
    settings.egKeys = $("eg-keys").checked;
    remember();
    showEgKeys();
  });

  $("pause").addEventListener("change", () => {
    settings.pauseMs = Number($("pause").value);
    remember();
    $("pause").value = settings.pauseMs;
  });

  // Another page (the hardware page in another tab) changed the settings.
  window.addEventListener("storage", () => {
    settings = loadSettings();
    renderTargets();
  });

  // MIDI is asked for on first use: the first send (or "ask for MIDI
  // again"), not when the page opens. Until then the status line says so.
  showPort("Port: XD7 asks for MIDI on the first send. Allow it when the browser asks.");
  let opening = null;

  function openOnce() {
    opening ??= connect().finally(() => { opening = null; });
    return opening;
  }

  async function connect() {
    $("retry").hidden = true;
    showPort("Port: asking for MIDI. Allow it when the browser asks.");
    try {
      access = await openMidi();
    } catch (e) {
      access = null;
      output = null;
      showPort(e instanceof SendError ? e.message : String(e), true);
      $("retry").hidden = false;
      return;
    }
    access.onstatechange = refreshPorts;
    refreshPorts();
  }

  // The only output is used without being saved as the choice, so a
  // remembered choice survives a day with one cable and is matched again by
  // name when the ports change.
  function refreshPorts() {
    const outputs = outputsOf(access);
    output = chooseOutput(outputs, settings.port);
    const select = $("output");
    $("output-row").hidden = outputs.length < 2;
    select.replaceChildren();
    if (outputs.length >= 2) {
      const prompt = new Option("Choose an output", "");
      prompt.disabled = true;
      select.append(prompt, ...outputs.map((o) => new Option(o.name, o.id)));
      select.value = output ? output.id : "";
    }
    if (output) {
      showPort(`Port: ${output.name}`);
    } else {
      showPort(noOutputMessage(outputs), outputs.length === 0);
    }
  }

  $("output").addEventListener("change", () => {
    output = outputsOf(access).find((o) => o.id === $("output").value) ?? null;
    if (output) {
      settings.port = output.name;
      remember();
      showPort(`Port: ${output.name}`);
    }
  });

  $("retry").addEventListener("click", openOnce);

  // Send one voice ({ voice, addendum } data bytes) to the targets that are
  // on, and say on the status line what went: the time, the label, the
  // message count and where each message went. Asks for MIDI first when it
  // has not been asked for yet. Resolves true when sent.
  async function send(voice, label, options) {
    if (!access) await openOnce();
    if (!output) {
      showResult(`${label} not sent. ${access ? noOutputMessage(outputsOf(access)) : "MIDI is not open."}`, true);
      return false;
    }
    let plan;
    try {
      plan = await sendVoice(output, voice, settings, options);
    } catch (e) {
      showResult(`${label} not sent. ${e instanceof SendError ? e.message : String(e)}`, true);
      return false;
    }
    if (!plan) return false; // replaced by a newer send, which reports itself
    const time = new Date().toLocaleTimeString("en-GB");
    const count = plan.length === 1 ? "1 message" : `${plan.length} messages`;
    showResult(`${time}: ${label}, ${count}: ${describePlan(plan)}.`);
    return true;
  }

  // Make one move of a control in the targets' edit buffers: writes, a list
  // of { parameter, value }, each sent in order as a parameter change to the
  // targets that are on (parameter-change.js). The status line stays quiet
  // when the move goes out, so a drag does not fill it; when any of it
  // cannot go, the status line says why once, naming label (what the move
  // was to show, "Operator 1 coarse 2.00"). Asks for MIDI first when it has
  // not been asked for yet. Resolves to one entry per write: true when sent,
  // false when not sent, and null when a newer change to the same parameter
  // replaced it. When any write cannot be planned, none is sent, and each
  // still replaces an older change to its parameter that is waiting, so the
  // sliders and the instruments agree. Once a write fails, the later ones
  // are not sent (send.js, sendMove), so a pair never goes half out. A write
  // to a parameter none of the targets that are on has (unison, with only
  // the TX816 on) has no message to send and counts as sent.
  async function change(writes, label) {
    if (!access) await openOnce();
    const notSent = (e) => {
      const why = e instanceof SendError || e instanceof ChangeRefused ? e.message : String(e);
      showResult(`${label} not sent. ${why}`, true);
    };
    let plans;
    try {
      if (!output) throw new SendError(access ? noOutputMessage(outputsOf(access)) : "MIDI is not open.");
      plans = writes.map((write) => planChange(write, settings));
    } catch (e) {
      for (const { parameter } of writes) dropWaitingChange(parameter);
      notSent(e);
      return writes.map(() => false);
    }
    const anyOn = targetsOn(settings).length > 0;
    const going = writes
      .map(({ parameter }, i) => ({ parameter, plan: plans[i], at: i }))
      .filter(({ plan }) => !anyOn || plan.length > 0);
    const ended = await Promise.allSettled(sendMove(output, going, CHANGE_PAUSE_MS));
    const failed = ended.find((result) => result.status === "rejected");
    if (failed) notSent(failed.reason);
    const sent = writes.map(() => true);
    ended.forEach((result, i) => {
      sent[going[i].at] = result.status === "rejected" ? false : result.value === null ? null : true;
    });
    return sent;
  }

  renderTargets();

  return { send, change, showResult };
}
