import { watchStatus, connectionIssue } from "./chat-status.js";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { SquarePen } from "lucide-react";
import { decisionLabel, deletionSummary } from "../decisions.ts";
import { mountPicker, watchStartup } from "./model-picker.js";
import { boot } from "/runtime/index.js";
import { OtariConnect } from "/runtime/otari-connect.js";

// Use one fixed authorization origin for PKCE, issuer validation and exchange.
OtariConnect.ISSUER = "https://api.otari.ai";
OtariConnect.AUTHORIZE_URL =
  OtariConnect.ISSUER + "/api/v1/oauth/apps/authorize";
OtariConnect.TOKEN_URL = OtariConnect.ISSUER + "/api/v1/oauth/apps/token";
OtariConnect.SUGGESTED_LIMIT = "0.10";
OtariConnect.SUGGESTED_EXPIRATION = "1-hour";
const privateView = /^\/private(?:\/|$)/.test(location.pathname);
const draftKey = privateView ? "private-question" : "pending-question";
let approved = false;
const base = new URL("/", import.meta.url);
const status = document.querySelector("#status");
const stopWatching = watchStartup(status);
boot("#agent-app", {
  originUrl: base.href,
  sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
})
  .then(({ engine }) => {
    stopWatching?.();
    // Keep structured policy context, never the model's previous answer as evidence.
    let previous;
    window.addEventListener("discard-result", () => {
      previous = undefined;
    });
    window.addEventListener("evidence", ({ detail }) => {
      if (detail.name === "compare_policy" && detail.result.ok)
        previous = { depth: detail.result.depth, pin: detail.result.pin };
    });
    document.querySelector("#ns-newchat").addEventListener("click", () => {
      previous = undefined;
    });
    const turn = engine.streamTurn.bind(engine);
    engine.streamTurn = (question, options) => {
      engine.resetHistory();
      const rule = previous ?? { depth: 3, pin: "" };
      const context =
        "Previous comparison: " +
        JSON.stringify(rule) +
        ". Use a fresh tool result. Preserve prior constraints unless changed. Ask for clarification if a version is ambiguous. ";
      return turn(context + "Operator request: " + question, options);
    };
    mountComposer(engine);
    status.hidden = true;
  })
  .catch((error) => {
    stopWatching?.();
    console.error(error);
    status.textContent = "Couldn’t load chat. ";
    const retry = document.createElement("button");
    retry.textContent = "Retry";
    retry.onclick = () => location.reload();
    status.append(retry);
  });

function mountComposer(engine) {
  const $ = (s) => document.querySelector(s);
  const bar = $(".ns-inputbar"),
    original = $("#ns-input"),
    submit = $("#ns-send"),
    fresh = $("#ns-newchat"),
    settings = $(".ns-settings"),
    msgs = $("#ns-msgs");
  const connected = !!engine.byokKey && engine.byokKey !== "demo";
  settings.open = false;
  // At boot the runtime adds a greeting and, after OAuth, a setup message.
  // The welcome screen and model picker already carry these states.
  msgs.querySelectorAll(".ns-msg.bot").forEach((message) => {
    message.hidden = true;
  });
  watchStatus(msgs);
  original.id = "runtime-input";
  submit.id = "runtime-submit";
  original.hidden = submit.hidden = true;
  fresh.removeAttribute("style");
  fresh.title = "New Chat";
  fresh.setAttribute("aria-label", fresh.title);
  createRoot(fresh).render(
    createElement(SquarePen, {
      size: 17,
      strokeWidth: 1.75,
      "aria-hidden": true,
    }),
  );
  fresh.hidden = true;
  msgs.before(fresh);
  bar.before($("#receipt"));
  const draft = document.createElement("textarea"),
    send = document.createElement("button"),
    model = document.createElement("button"),
    hint = document.createElement("span");
  draft.rows = 1;
  draft.id = "ns-input";
  draft.setAttribute("aria-label", "Message agent");
  send.id = "ns-send";
  model.id = "provider";
  hint.id = "progress";
  hint.role = "status";
  const modelId = $("#ns-model").value;
  const modelName = document.createElement("span");
  modelName.textContent = connected
    ? modelId.split("/").pop() || "Model Settings"
    : "Connect Model";
  model.append(modelName);
  model.title = connected && modelId ? modelId : "Model Settings";
  bar.append(draft, model, hint, send);
  const openPicker = mountPicker(settings, model, connected, () =>
    sessionStorage.setItem(draftKey, draft.value),
  );
  let assessment;
  const evidence = new Map();
  window.addEventListener("evidence", ({ detail }) => {
    if (!active || stopping) return;
    if (detail.result.ok && detail.name === "inventory") {
      for (const row of detail.result.resources) evidence.set(row.name, row);
    }
    if (detail.result.ok && detail.name === "inspect_resource")
      evidence.set(detail.result.name, detail.result);
    if (detail.name === "compare_policy")
      assessment = detail.result.ok ? detail.result : null;
  });
  let abort,
    stopping = false,
    last = "",
    esc,
    active = false;
  // The runtime exposes steering. Cancel model I/O separately, retaining its deadline signal.
  const llm = engine.top.llm,
    chat = llm.chat.bind(llm);
  llm.chat = (opts) => {
    const signal = abort?.signal;
    if (!signal) return chat(opts);
    signal.throwIfAborted();
    return chat({
      ...opts,
      signal: opts.signal ? AbortSignal.any([signal, opts.signal]) : signal,
    });
  };
  const stream = engine.streamTurn.bind(engine);
  engine.streamTurn = (question, options) => {
    evidence.clear();
    assessment = null;
    fresh.hidden = false;
    last = question;
    abort = new AbortController();
    draft.value = "";
    active = true;
    msgs.querySelectorAll(".retry").forEach((e) => e.remove());
    render();
    return stream(question, options);
  };
  function render() {
    const stop = active && !draft.value.trim();
    send.className = stopping ? "pending" : stop ? "stop" : "send";
    send.disabled = stopping || (!active && !draft.value.trim());
    send.title = stopping
      ? "Stopping…"
      : stop
        ? "Stop (Esc twice)"
        : active
          ? "Send guidance"
          : "Send message";
    send.setAttribute("aria-label", send.title);
    send.setAttribute("aria-busy", String(stopping));
    draft.placeholder = active ? "Add guidance…" : "Ask about your resources…";
    hint.textContent = stopping
      ? "Stopping…"
      : active
        ? esc
          ? "Esc again to stop"
          : ""
        : "";
    model.disabled = active;
    draft.style.height = "auto";
    draft.style.height = Math.min(140, draft.scrollHeight) + "px";
  }
  function cancel() {
    if (!active || stopping) return;
    stopping = true;
    render();
    abort.abort();
  }
  function run() {
    if (send.disabled) return;
    if (active && !draft.value.trim()) return cancel();
    if (!connected) {
      sessionStorage.setItem(draftKey, draft.value);
      openPicker();
      return;
    }
    if (privateView && !approved) {
      const host = new URL(llm.baseUrl).hostname;
      if (
        !["127.0.0.1", "localhost"].includes(host) &&
        !window.confirm(
          "Send questions and private snapshot results, including Worker and resource names, to " +
            host +
            " for this page session?",
        )
      )
        return;
      approved = true;
    }
    sessionStorage.removeItem(draftKey);
    original.value = draft.value;
    submit.click();
    if (active && original.value === "") {
      evidence.clear();
      assessment = null;
      last += "\n" + draft.value;
      draft.value = "";
    }
    render();
    draft.focus();
  }
  send.onclick = run;
  draft.oninput = () => {
    sessionStorage.removeItem(draftKey);
    render();
  };
  draft.onkeydown = (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!e.repeat && draft.value.trim()) run();
    }
  };
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.repeat || e.isComposing) return;
    if (settings.open) {
      settings.open = false;
      draft.focus();
      return;
    }
    if (!active) return;
    if (esc) {
      clearTimeout(esc);
      cancel();
    } else {
      esc = setTimeout(() => {
        esc = null;
        render();
      }, 1000);
      render();
    }
  });
  new MutationObserver(() => {
    if (bar.dataset.turnActive === "true") return;
    clearTimeout(esc);
    esc = null;
    const tail = msgs.lastElementChild,
      failed = tail?.textContent.startsWith("⚠");
    if (!stopping && !failed && assessment && tail?.matches(".ns-msg.bot")) {
      // Render the policy tool's final decision, excluding superseded model prose.
      const { depth, pin, decision } = assessment;
      tail.style.whiteSpace = "pre-line";
      const title = document.createElement("strong");
      title.textContent =
        (depth === 0
          ? "Current only"
          : depth + " prior deployment" + (depth === 1 ? "" : "s")) +
        (pin ? " + " + pin : "");
      tail.replaceChildren(
        title,
        document.createTextNode(
          "\n\n" +
            decision.replaceAll(
              /\. (?=Review |Keep |No Worker bindings |No resources )/g,
              ".\n\n",
            ),
        ),
      );
    }
    if (!stopping && !failed && !assessment && tail?.matches(".ns-msg.bot")) {
      const terms = new Set(last.toLowerCase().split(/[^a-z0-9_-]+/));
      const rows = [...evidence.values()];
      const named = rows.filter((r) => terms.has(r.name.toLowerCase()));
      const results = named.length ? named : rows.length === 1 ? rows : [];
      if (results.length) {
        tail.replaceChildren();
        for (const row of results) {
          const title = document.createElement("strong"),
            body = document.createElement("p");
          title.textContent = row.name + " · " + decisionLabel(row.verdict);
          const current = row.hits
            .filter((h) => h.depth === 0)
            .map((h) => h.target);
          body.textContent = current.length
            ? "Live Worker bindings include " + current.join(", ") + "."
            : row.hits.length
              ? "Keep it for rollback to " +
                row.hits.map((h) => h.target).join(", ") +
                "."
              : row.verdict === "Candidate"
                ? "No Worker binding was found in the checked deployments. Verify direct clients, retention and backups before deleting it."
                : "Deployment coverage is incomplete. Resolve missing history first.";
          tail.append(title, body);
        }
      } else if (rows.length) {
        const candidates = rows
          .filter((r) => r.verdict === "Candidate")
          .map((r) => r.name);
        tail.textContent =
          "Checked " +
          rows.length +
          " resources. " +
          deletionSummary(candidates);
      } else if (privateView)
        tail.textContent =
          "No verified result. Ask about a specific resource or rollback policy.";
    }
    if (stopping || failed) {
      window.dispatchEvent(new Event("discard-result"));
      if (failed) tail.remove();
      const notice = document.createElement("div"),
        retry = document.createElement("button");
      notice.className = "turn-note";
      const issue = failed && !stopping && connectionIssue(tail.textContent);
      notice.textContent = stopping
        ? "Stopped"
        : issue || tail.textContent.replace(/^⚠️?\s*/, "");
      retry.className = "retry";
      retry.textContent = issue ? "Switch Model" : "Retry";
      retry.onclick = () => {
        if (issue) {
          if (!draft.value) draft.value = last;
          render();
          openPicker();
          return;
        }
        if (!draft.value) {
          draft.value = last;
          render();
          run();
        } else draft.focus();
      };
      notice.append(retry);
      msgs.append(notice);
      msgs.scrollTop = msgs.scrollHeight;
    }
    stopping = active = false;
    abort = null;
    render();
  }).observe(bar, { attributes: true, attributeFilter: ["data-turn-active"] });
  fresh.onclick = () => {
    fresh.hidden = true;
    settings.open = false;
    draft.value = "";
    sessionStorage.removeItem(draftKey);
    render();
    draft.focus();
  };
  draft.value = sessionStorage.getItem(draftKey) || "";
  sessionStorage.removeItem(draftKey);
  render();
}
