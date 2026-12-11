# ingredientlens

Condition-aware ingredient and product checks with evidence tiers, cited. ingredientlens is a local forwarding client for the hosted MCP service at mcp.healthai.com: it answers `tools/list` on your own machine from the captured tool definitions and forwards every call to the service, returning the answers exactly as they come back. Verdicts are evidence-tiered ingredient assessments; they are not medical advice or personal safety determinations.

## The tools

- **`check_ingredient`** — Look up a cosmetic/food/supplement ingredient in Clarity's condition-aware database. Required: `name`.
- **`check_stack`** — Audit a supplement/ingredient STACK in one call: per-item condition-lens verdicts (evidence-graded, cited where citations exist) PLUS every curated ingredient-to-ingredient interaction found WITHIN the stack (type, severity, mechanism, source). Required: `ingredients`.
- **`find_alternatives`** — Find 2-3 safer swaps for a flagged product: same-category products that rate good/excellent on Clarity's general food/skincare quality score AND contain no ingredient flagged for the given condition lens.
- **`strain_lookup`** — Look up a cannabis or mushroom species/strain in Clarity's database. Required: `species`.
- **`scan_barcode`** — Look up a product by barcode (Open Food Facts / Open Beauty Facts), match its ingredients against Clarity's database, return which ingredients are flagged for the given condition lens, AND flag any active FDA recall for the product (recall_flag + recalls[], sourced from FDA — verify via source_url). Required: `barcode`.
- **`validate_claim`** — Fact-check a free-text health/safety claim against Clarity's human-curated, evidence-graded database. Required: `statement`.
- **`check_interaction`** — Check Clarity's curated ingredient-to-ingredient interaction database. Required: `ingredient_a`.
- **`score_product`** — Get Clarity's product quality score by barcode. Required: `barcode`.
- **`check_recall`** — Check whether a consumer product or brand has an FDA/consumer recall on file — supplements, food, cosmetics (NOT medical devices). Required: `brand`.

## Install and run

As an MCP server via npm:

```bash
npx -y @reneturcios/ingredientlens mcp
```

MCP client configuration:

```json
{
  "mcpServers": {
    "ingredientlens": {
      "command": "npx",
      "args": ["-y", "@reneturcios/ingredientlens", "mcp"]
    }
  }
}
```

As a container:

```bash
docker run -i ghcr.io/cloudcorprecords/ingredientlens
docker run --rm ghcr.io/cloudcorprecords/ingredientlens check_ingredient '<json-args>'
```

## CLI

One binary serves both the command line and the MCP server. Each tool is a subcommand taking a single JSON string with that tool's arguments:

```bash
ingredientlens check_ingredient '{"name":"test name"}'
ingredientlens check_stack '{"ingredients":["a","b"]}'
ingredientlens --version
```

Exit codes: `0` when the forwarded call succeeds, `1` when the upstream result is an error, and `2` for usage problems such as an unknown subcommand or a malformed JSON argument.

## Configuration

- `UPSTREAM_BASE_URL` — Overrides the upstream endpoint. The default is the pinned hosted endpoint, `https://mcp.healthai.com`. (The override variable is a reconstruction added by this rebuild.)

The upstream registry record declares no headers on its remote, so ingredientlens sends no authentication header of any kind — the calls are keyless.

Upstream failures — a JSON-RPC error from the service, a non-2xx response, an unreadable body, or a request that fails outright — are reported to the caller as an error result whose text starts with `ingredientlens error:`.

## How forwarding works

The first forwarded call opens a session: an `initialize` request (protocol version `2025-03-26`), followed by a `notifications/initialized` notification, then the `tools/call` itself. If the service answers the initialize request with an `Mcp-Session-Id` header, that value is carried on every later request, and the open session is reused for the rest of the process. Replies are accepted either as plain JSON or as server-sent events. Successful results pass through verbatim, including any `isError` flag and any extra fields the service includes. The kept captured surface is 9 tools.

## Development

```bash
npm install
npm run build   # tsc -> dist/ (dist/cli.js is the bin)
npm test        # tsx --test test/*.test.ts — stubbed upstream, no network
npm run dev     # run the CLI from source
```

The test suite checks the served tool list against the captured fixture, exercises the session handshake and its reuse, asserts that no `Authorization` header is sent under any environment, and verifies that arguments go upstream untouched and results come back untouched.

## License

MIT — see `LICENSE`. Copyright (c) 2026 Rene Turcios.
