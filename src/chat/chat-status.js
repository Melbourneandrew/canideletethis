// The reference runtime announces tool events. Keep the visible labels short
// enough for the same status line on narrow screens.
const progress = {
  "turn.started": "Reading your question…",
  "turn.steering.received": "Updating the request…",
  "turn.steering.applied": "Updating the request…",
  "agent.started": "Checking resources…",
  "agent.completed": "Preparing the answer…",
  "tool.started": "Checking bindings…",
  "tool.completed": "Reviewing the evidence…",
};

export function watchStatus(messages) {
  const observer = new MutationObserver(() => {
    const line = messages.querySelector(".ns-turn-status");
    if (!line) return;
    const copy = line.querySelector(".ns-turn-status-text");
    const label = progress[line.dataset.statusType];
    if (copy && label && copy.textContent !== label) copy.textContent = label;
  });
  observer.observe(messages, { subtree: true, childList: true });
}

export function connectionIssue(text) {
  if (/connect to the local AI router/i.test(text))
    return "Can’t reach the local model. Check that it’s running and that your browser allows local network access.";
  if (/HTTP 402/i.test(text)) {
    return /insufficient funds/i.test(text)
      ? "Your provider is out of credit. Add funds or switch models."
      : "Your provider declined this request. Check your billing settings.";
  }
  if (/HTTP 401/i.test(text))
    return "Your provider rejected this key. Reconnect or use another provider.";
  return null;
}
