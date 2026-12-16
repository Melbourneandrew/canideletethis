import { registerActions as registerDemo } from "../assets/actions.js";
export function registerActions(actions) {
  registerDemo({
    register: (definition) =>
      actions.register({
        ...definition,
        availability: "bridge",
        callerOrigins: ["*"],
      }),
  });
}
