import {
  getSelectedByokProfile,
  loadTabByokSetup,
  saveTabByokSetup,
  selectByokProfile,
} from "/runtime/byok.js";

// The reference runtime must check a saved endpoint before mounting its UI.
// Keep the picker reachable even if that endpoint never responds.
const switchKey = "open-model-picker";
export function watchStartup(status) {
  const selected = getSelectedByokProfile();
  const router = loadTabByokSetup(selected).router;
  if (!router) return;
  const profileId = selected?.router === router ? selected.id : null;
  const timer = setTimeout(() => {
    const change = document.createElement("button");
    change.type = "button";
    change.textContent = "Switch Model";
    change.className = "retry";
    change.onclick = () => {
      // Leave all named profiles intact. Don't change another tab's choice.
      if (profileId && getSelectedByokProfile()?.id === profileId)
        selectByokProfile("");
      saveTabByokSetup({});
      sessionStorage.setItem(switchKey, "1");
      location.reload();
    };
    status.replaceChildren("Waiting for the model provider…", change);
  }, 5000);
  return () => clearTimeout(timer);
}

// Keep the reference controls and listeners. In particular, only the runtime
// handles credentials, the PKCE exchange, profile storage and model checks.
export function mountPicker(settings, model, connected, rememberDraft) {
  const find = (selector) => settings.querySelector(selector);
  const body = find(".ns-settings-body");
  const hint = find("#ns-profile-hint");
  const summary = find("summary");
  const manual = find(".ns-settings-advanced");
  const form = find(".ns-settings-advanced-body");
  const key = find("#ns-key");
  const profile = find("#ns-profile");
  const apply = find("#ns-apply");
  const activeProfile = connected ? getSelectedByokProfile()?.id : null;
  // Keep an eight-pixel gap when the draft grows or the mobile keyboard opens.
  const bar = model.closest(".ns-inputbar");
  const reposition = () =>
    settings.style.setProperty("--picker-bottom", bar.offsetHeight + 22 + "px");
  new ResizeObserver(reposition).observe(bar);
  reposition();

  settings.id = "model-picker";
  model.setAttribute("aria-controls", settings.id);
  summary.textContent = connected ? "Model Settings" : "Choose a Provider";
  summary.setAttribute("aria-label", "Close model picker");
  const current = find("#ns-in-use");
  current.hidden = !connected;
  if (connected) {
    current.textContent = current.textContent
      .replace(/^In use: /, "")
      .split(" · ")
      .slice(0, 2)
      .join(" · ");
  }

  const providers = document.createElement("div");
  providers.className = "providers";
  for (const name of ["otari", "openrouter"]) {
    const button = find("#ns-connect-" + name);
    if (!button) continue;
    providers.append(button);
    button.addEventListener("click", rememberDraft);
  }
  current.after(providers);
  manual.querySelector("summary").textContent = "Use an API Key";
  manual.open = !providers.childElementCount;
  const keyLabel = key.closest("label");
  keyLabel.querySelector("span").textContent = "API Key";
  key.placeholder = "Paste API key";
  const endpoint = find("#ns-router").closest("label");
  endpoint.firstChild.textContent = "Provider URL";
  find("#ns-model-label").textContent = "Model";
  find("#ns-model").placeholder = "Provider default";
  const saved = profile.closest("label");
  saved.firstChild.textContent = "Saved Connection";
  const forget = find("#ns-delete-profile");
  forget.textContent = "Forget";
  forget.title = "Remove this saved connection from this browser";
  const savedRow = document.createElement("div");
  savedRow.className = "saved-connection";
  savedRow.append(saved, forget);
  form.prepend(savedRow, keyLabel);
  // The last action saves the profile and applies it in one step.
  apply.textContent = "Connect";
  form.append(apply);
  // The runtime checks /models before reloading. A browser may leave that
  // request pending while it waits for local network permission.
  let slow;
  apply.addEventListener("click", () => {
    rememberDraft();
    if (
      !key.value.trim() ||
      !find("#ns-model").value.trim() ||
      document.activeElement === find("#ns-model")
    )
      return;
    apply.disabled = true;
    apply.textContent = "Connecting…";
    hint.hidden = true;
    slow = setTimeout(() => {
      hint.textContent =
        /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(
          find("#ns-router").value,
        )
          ? "Still waiting. Check your local model server and browser permissions."
          : "Still waiting. Check the provider URL or choose another provider.";
    }, 8000);
  });
  key.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) apply.click();
  });

  function syncProfiles() {
    savedRow.hidden = profile.options.length < 2;
    if (profile.options[0]) profile.options[0].textContent = "New connection";
    forget.hidden = !profile.value;
  }
  new MutationObserver(syncProfiles).observe(profile, { childList: true });
  syncProfiles();
  profile.addEventListener("change", () => {
    if (!profile.value) {
      key.value = "";
      key.dispatchEvent(new Event("input"));
      key.focus();
    }
    syncProfiles();
  });
  key.addEventListener("input", syncProfiles);
  // The library removes the named profile but otherwise keeps the applied
  // key in this tab. Forgetting it should never switch to another account.
  forget.addEventListener("click", () => {
    // The runtime has removed the selected profile by now. Keep a different
    // connection active when removing a dormant profile.
    const remaining = [...profile.options].find(
      (option) => option.value === activeProfile,
    );
    if (remaining) selectByokProfile(activeProfile);
    else selectByokProfile("");
    if (!remaining) saveTabByokSetup(null);
    rememberDraft();
    location.reload();
  });

  for (const name of ["otari", "openrouter"]) {
    const box = find(".ns-" + name + "-key");
    const link = box.querySelector("a");
    link.textContent =
      name === "otari" ? "Manage Otari Key ↗" : "Manage OpenRouter Key ↗";
    box.replaceChildren(link);
    form.append(box);
  }
  find(".ns-start-actions").remove();
  body
    .querySelectorAll(":scope > .ns-hint:not(#ns-profile-hint)")
    .forEach((el) => el.remove());
  // The runtime still updates its provider defaults and tool catalogue.
  // Keep these out of the credential form.
  find(".ns-profile-actions").hidden = true;
  find("#ns-profile-name").closest("label").hidden = true;
  find(".ns-key-help").classList.add("picker-hidden");
  document.querySelector(".ns-action-status")?.setAttribute("hidden", "");
  hint.setAttribute("role", "status");
  function message() {
    const text = hint.textContent;
    if (apply.disabled) {
      clearTimeout(slow);
      apply.disabled = false;
      apply.textContent = "Connect";
    }
    hint.hidden =
      !text ||
      /^(To start,|Connected to |Saved setups are|Saved in |Saved on |Loaded setup |Saved setup )/.test(
        text,
      ) ||
      text.includes("key detected.");
    if (text.startsWith("API key is required.")) {
      hint.textContent = "Enter an API key to connect.";
    } else if (/sign-in failed/i.test(text)) {
      const provider = text.includes("Otari") ? "Otari" : "OpenRouter";
      hint.textContent = text.includes("reply did not come")
        ? provider +
          " returned an unexpected sign-in address. Use an API key instead."
        : provider + " couldn’t connect. Try again or use an API key.";
      settings.open = true;
    } else if (text.includes("sign-in was")) {
      hint.textContent = "Connection canceled.";
    } else if (text.includes("can't tell which provider")) {
      hint.textContent = "Check the provider URL before connecting.";
    } else if (text.includes("Save and start")) {
      hint.textContent = text.replaceAll("Save and start", "Connect");
    }
  }
  new MutationObserver(message).observe(hint, { childList: true });
  message();
  manual.addEventListener("toggle", () => {
    if (!manual.open && hint.textContent === "Enter an API key to connect.")
      hint.hidden = true;
  });
  function sync() {
    model.setAttribute("aria-expanded", String(settings.open));
    if (!settings.open && providers.childElementCount) manual.open = false;
  }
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
  if (sessionStorage.getItem(switchKey)) {
    sessionStorage.removeItem(switchKey);
    open();
  }
  return open;
}
