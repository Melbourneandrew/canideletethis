import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionIssue } from "../src/chat/chat-status.js";
test("credit and authorization failures offer a provider change, not a blind retry", () => {
  assert.match(
    connectionIssue(
      "HTTP 402: Insufficient funds ($0.00) to serve this request.",
    ),
    /out of credit/,
  );
  assert.match(
    connectionIssue("HTTP 402: No pricing is configured"),
    /billing/,
  );
  assert.match(connectionIssue("HTTP 401: Invalid API key"), /Reconnect/);
  assert.equal(connectionIssue("HTTP 503: Gateway unavailable"), null);
});
test("an unreachable local model offers the same provider switch", () => {
  assert.match(
    connectionIssue(
      "Couldn’t connect to the local AI router at 127.0.0.1:8111.",
    ),
    /local network access/,
  );
});
