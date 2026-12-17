# Can I Delete This?

See which Cloudflare Worker releases still need a KV namespace, R2 bucket or D1 database. Run a read-only retirement review before removing anything.

[Open the synthetic demo](https://canideletethis.melbourneandrew.workers.dev/) · [Agent manifest](https://canideletethis.melbourneandrew.workers.dev/agent-manifest.json)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Melbourneandrew/canideletethis)

The button deploys a public synthetic inventory with 35 resources and 47 Workers. It grants no access to your resources and requires no inference secrets on the Worker.

## Try a rollback exception

1. Open legacy-sessions. The current auth-api release uses a different binding. The third previous release, v42, still references the namespace. [Cloudflare can block a rollback when a required resource has been removed](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/).
2. Ask “Keep one prior deployment. What changes?” The agent flags legacy-sessions for review because deleting it would block rollback to v42.
3. Ask “Also pin auth-api v42.” The agent recommends keeping the namespace. The inventory always shows the baseline while chat compares scenarios.

The table works without a key. For chat, open **Connect Model**. Sign in with **Otari** or **OpenRouter**, or expand **Use an API Key** to enter a key, model and provider URL. Check the destination before connecting. The browser sends your question and the relevant evidence directly to your provider.

The Otari sign-in suggests a $0.10 spending limit and a one-hour expiry. The limit caps spending from your existing balance. A zero balance may cause an HTTP 402 response. Select **Switch Model** to keep your question while changing providers. Open **Use an API Key** to forget a saved connection in this browser. To revoke an Otari key, use [Otari’s key manager](https://otari.ai/dashboard/keys).

OpenRouter starts with a [free model](https://openrouter.ai/google/gemma-4-31b-it:free) and requires a sign-in. For local inference, run the site and your OpenAI-compatible model on localhost. Some browsers block a hosted page from contacting a local server. If startup stalls on a saved connection, **Switch Model** reopens the picker and keeps your saved profiles.

Ask “Keep one previous deployment everywhere, but let me roll back auth-api to v42. Which resources does that protect?” The agent turns a global rule and a named exception into arguments for the same decision engine the table uses. Expand View Evidence to inspect the tool result. Check the displayed scope before relying on generated prose. If no fresh result appears, check the deployment history directly.

## How to read decisions

|Decision|Meaning|
|---|---|
|Delete|No binding was found in the inspected versions. Verify other clients, backups and retention before deleting.|
|Review|Dropping the resource could cost an older rollback, or coverage is incomplete.|
|Keep|Only older Worker versions reference it. A protected rollback needs it.|
|In use|A current Worker version has a binding. Traffic is unknown.|

The table puts red **Delete** recommendations first. Hover over a decision, focus a row with Tab or expand it to see the evidence. The agent protocol calls a deletion recommendation `Candidate`.

This checks binding references in the current and up to three prior deployments of each listed Worker, including split traffic. It cannot establish that a resource is unused or guarantee a rollback will succeed. Review Pages, direct API clients, older deployments, custom domains, backups, retention, other accounts and anything outside the scope of your token. There is no delete operation.

## Run locally

Use Node 24.12+ or 26 and npm. Run `npm ci`, `npm run check` and `npm run dev`. Run `npm run deploy` for your own Cloudflare account after checking the Worker name in wrangler.jsonc.

The collector runs separately. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN through your shell’s secret manager. Restrict the token to one account with read access for Workers Scripts, Workers KV Storage, D1 and Workers R2 Storage. Run `npm run scan`. It writes inventory.private.json outside public/. Treat that file as sensitive. A failed scan may leave the previous file in place. Check asOf. Large or incomplete listings fail closed. A Worker with missing history suppresses deletion recommendations across the account.

## Private review

1. Copy wrangler.jsonc to the ignored wrangler.private.json for account-specific configuration. Set PRIVATE_HOST to the exact protected hostname. Deploy with `npx wrangler deploy --config wrangler.private.json` on every update to preserve your private bindings. Keep the public homepage and agent files reachable. Protect /private and all descendants on the same hostname with a Cloudflare Access self-hosted application allowing only the intended users. Set ACCESS_TEAM to the team slug and ACCESS_AUD to that application’s audience. Restrict alternate hostnames.
2. Configure a private R2 bucket binding named PRIVATE_STORE. Leave public bucket access off. Upload the reviewed snapshot as inventory.json in that bucket. Never put it in the static directory.
3. Visit /private. The Worker checks Access assertions before serving either the console or /private/snapshot. Verify that unsigned requests fail and that the timestamp matches. Refresh snapshots by rerunning the collector. The private chat uses the same three tools against the authenticated snapshot in the top-level document. Public bridge calls use only the synthetic inventory. External inference requires confirmation before sending private evidence. Supported private providers are Otari, OpenRouter or a local compatible server at http://127.0.0.1:8111. The provider may receive the full inventory of names and binding references. Use a trusted device and provider.

## Open Agentic Web

A portable Neuro SAN definition runs in the visitor’s browser with the challenge’s reference runtime. The network URL is [retirement](https://canideletethis.melbourneandrew.workers.dev/retirement). A peer resolves agent-manifest.json and can use three synthetic reads through the action bridge. inventory lists resources, inspect_resource looks up a name, and compare_policy accepts depth 0–3 plus an optional pin such as auth-api v42. Each comparison is independent. The public bridge never reads the private snapshot.

The typed policy and collector use Effect 4. React displays the console, Vercel AI SDK defines the tools, Streamdown renders evidence, and the reference runtime controls model selection, consent and tool execution. Regenerate network files with `npm run network` after editing public/retirement.hocon. We use a fixed evidence UI and leave the optional generative CRUSE UI off.

To repeat the official check, clone [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) and run `node conformance/check_site.mjs https://canideletethis.melbourneandrew.workers.dev/ --scripted-only` from that checkout. This exercises the page with a scripted provider. Follow the checker’s instructions for a real provider test.

## Credits

The browser runtime, network compiler, bridge template and HOCON template are from [Cognizant AI Lab’s agentify-website kit](https://github.com/cognizant-ai-labs/agentic-web/tree/295c757a81b70408c2fc8dce4f69ebde1fa45461/skills/agentify-website). The runtime and its included license are preserved. The manifest, network, page integration and bridge adapter were adapted for this project. See LICENSE.
