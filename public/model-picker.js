// Keep the reference runtime's form controls and listeners, including PKCE.
export function mountPicker(settings, model, draft, connected, privateView) {
  const find = (selector) => settings.querySelector(selector);
  const body = find(".ns-settings-body");
  const key = find("#ns-key");
  const hint = find("#ns-profile-hint");
  const advanced = find(".ns-settings-advanced");
  const summary = find("summary");
  summary.textContent = connected ? "Model Settings" : "Choose a Provider";
  settings.id = "model-picker";
  model.setAttribute("aria-controls", settings.id);
  const providers = document.createElement("div");
  providers.className = "providers";
  for (const name of ["otari", "openrouter"]) {
    const button = find("#ns-connect-" + name);
    if (!button) continue;
    providers.append(button);
    button.addEventListener("click", () => {
      sessionStorage.setItem(
        privateView ? "private-question" : "pending-question",
        draft.value,
      );
    });
  }
  body
    .querySelectorAll(":scope > .ns-hint:not(#ns-profile-hint)")
    .forEach((el) => el.remove());
  const label = key.closest("label");
  label.querySelector("span").textContent = providers.childElementCount
    ? "Or use an API key"
    : "API key";
  label.before(providers);
  key.placeholder = "Paste API key";
  const apply = find("#ns-apply");
  apply.textContent = "Connect";
  const manual = document.createElement("div");
  manual.className = "manual-key";
  label.before(manual);
  manual.append(label, apply);
  find(".ns-start-actions").remove();
  key.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) apply.click();
  });
  const profile = find("#ns-profile");
  const extra = find(".ns-settings-advanced-body");
  advanced.querySelector("summary").textContent = "Model and provider settings";
  const guide = document.createElement("details");
  guide.innerHTML = "<summary>Get an API key</summary>";
  guide.append(find(".ns-key-help"));
  extra.append(guide);
  const tools = document.querySelector(".ns-action-status");
  if (tools) extra.append(tools);
  extra.prepend(profile.closest("label"));
  const notice = document.createElement("p");
  notice.textContent = privateView
    ? "Your provider receives your questions and private resource names."
    : "Your provider receives your questions and relevant sample data.";
  notice.className = "model-privacy";
  body.append(notice);
  find("#ns-in-use").hidden = !connected;
  hint.setAttribute("role", "status");
  function message() {
    const text = hint.textContent;
    hint.hidden =
      !text || /^(To start,|Connected to |Saved in |Saved on )/.test(text);
    if (/sign-in failed/i.test(text)) {
      const provider = text.includes("Otari") ? "Otari" : "OpenRouter";
      hint.textContent = text.includes("reply did not come")
        ? provider +
          " returned an unexpected sign-in address. Use an API key instead."
        : provider + " couldn’t connect. Try again or use an API key.";
      settings.open = true;
    } else if (text.includes("sign-in was")) {
      hint.textContent = "Connection canceled.";
    }
  }
  new MutationObserver(message).observe(hint, { childList: true });
  message();
  const sync = () => model.setAttribute("aria-expanded", String(settings.open));
  sync();
  settings.addEventListener("toggle", sync);
  function open() {
    settings.open = true;
    settings.scrollTop = 0;
    (providers.firstElementChild || key).focus({ preventScroll: true });
  }
  model.onclick = () => {
    if (settings.open) settings.open = false;
    else open();
  };
  document.addEventListener("pointerdown", (event) => {
    if (!settings.contains(event.target) && !model.contains(event.target))
      settings.open = false;
  });
  summary.addEventListener("click", () => model.focus({ preventScroll: true }));
  return open;
}
