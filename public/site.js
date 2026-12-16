import { boot } from "./runtime/index.js";
const base = new URL("./", import.meta.url);
const status = document.querySelector("#status");
boot("#agent-app", {
  originUrl: base.href,
  sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
})
  .then(({ engine }) => {
    // Keep structured policy context, never the model's previous answer as evidence.
    let previous;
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
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first && engine.byokKey && engine.byokKey !== "demo")
      first.textContent =
        "I can compare rollback policies and check individual bindings. Which releases must stay recoverable?";
    status.textContent =
      "Browser runtime ready · Bring your own model key. Clear saved profiles on shared devices.";
  })
  .catch(() => {
    status.textContent =
      "Assistant unavailable. Reload to retry. The review still works.";
  });
