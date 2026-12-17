export type Policy = { depth: number; pin: string };
type Scope = Partial<Policy>;

// The model can run several comparisons in either order. Capture literal
// constraints from the operator, so a baseline lookup can't win by finishing last.
export function requestedScope(question: string, previous?: Policy): Scope {
  const text = question.replace(/[`"'’]/g, "");
  // Guidance is appended to the turn. The most recent explicit change to
  // each field wins, including removal of an earlier exception.
  const change = [
    ...text.matchAll(
      /\b(?:unpin|(?:clear|drop|remove|without) (?:the |that |my |a )?pin|(?:do not|dont|no) pin|(?:pin(?:ning)?|roll back)\s+([\w-]+)\s+(?:to\s+)?v(\d+))\b/gi,
    ),
  ].at(-1);
  const pin = change
    ? change[1]
      ? change[1] + " v" + change[2]
      : ""
    : previous?.pin || undefined;
  const count = [
    ...text.matchAll(
      /\b(?:current only|(zero|one|two|three|\d+)\s+(?:prior|previous|past)\s+(?:deployments?|versions?|releases?))\b/gi,
    ),
  ].at(-1);
  let depth;
  if (count) {
    const value = count[1]?.toLowerCase() ?? "zero";
    const word = ["zero", "one", "two", "three"].indexOf(value);
    depth = word < 0 ? Number(value) : word;
  } else if (change) depth = previous?.depth ?? 3;
  return { depth, pin };
}

export function policyPrompt(question: string, previous?: Policy) {
  const scope = requestedScope(question, previous);
  return [
    "Previous comparison (context only): " +
      JSON.stringify(previous ?? { depth: 3, pin: "" }),
    "Use fresh evidence. For a policy request call website_compare_policy with the requested scenario. Preserve unchanged settings. Later operator guidance overrides earlier constraints. Ask if a version is ambiguous.",
    "Operator request: " + question,
    "Explicit constraints for the comparison: " + JSON.stringify(scope),
  ].join("\n");
}

export function selectComparison<T extends { result: { ok: boolean } & Scope }>(
  calls: readonly T[],
  scope: Scope,
) {
  return calls.findLast(
    ({ result }) =>
      result.ok &&
      (scope.depth === undefined || result.depth === scope.depth) &&
      (scope.pin === undefined || result.pin === scope.pin),
  );
}
