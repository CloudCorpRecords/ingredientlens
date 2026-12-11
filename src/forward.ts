/**
 * ingredientlens core: a forwarding client for the hosted
 * MCP server at https://mcp.healthai.com.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://mcp.healthai.com
 * and may be replaced with the UPSTREAM_BASE_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `ingredientlens error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://mcp.healthai.com";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/ingredientlens.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "name": "check_ingredient",
    "title": "Check an ingredient",
    "description": "Look up a cosmetic/food/supplement ingredient in Clarity's condition-aware database. Returns verdict, evidence tier (Gold/Silver/Bronze), and citation for a given condition lens. Pass `lenses` (array) instead of `lens` to check several conditions in ONE call (profile-shaped checking, e.g. a user who is pregnant AND has MCAS) — results then carry a per-lens breakdown under `lenses{}`. Every result includes human_url, a live Clarity page to hand the user as the source link.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "name": {
          "type": "string",
          "minLength": 1,
          "description": "Ingredient name, e.g. 'niacinamide' or 'aged cheddar cheese'"
        },
        "lens": {
          "type": "string",
          "description": "Single condition lens",
          "enum": [
            "breastfeeding",
            "lactation",
            "pregnancy",
            "histamine",
            "mcas",
            "rosacea",
            "hs",
            "allergy",
            "all"
          ],
          "default": "all"
        },
        "lenses": {
          "type": "array",
          "maxItems": 4,
          "items": {
            "type": "string",
            "enum": [
              "breastfeeding",
              "lactation",
              "pregnancy",
              "histamine",
              "mcas",
              "rosacea",
              "hs",
              "allergy"
            ]
          },
          "description": "Multiple condition lenses in one call (anonymous max 3, keyed max 4); wins over `lens` when provided"
        }
      },
      "required": [
        "name"
      ]
    }
  },
  {
    "name": "check_stack",
    "title": "Audit a supplement stack",
    "description": "Audit a supplement/ingredient STACK in one call: per-item condition-lens verdicts (evidence-graded, cited where citations exist) PLUS every curated ingredient-to-ingredient interaction found WITHIN the stack (type, severity, mechanism, source). Use when a user takes multiple supplements together. Supports multi-lens via `lenses`. Absence of an interaction is NOT proof of safety — the curated set is growing. Every result includes human_url for the user.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "ingredients": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          },
          "minItems": 2,
          "maxItems": 10,
          "description": "2-6 ingredient/supplement names anonymously (2-10 with a key), e.g. ['iron','calcium','quercetin']"
        },
        "lens": {
          "type": "string",
          "description": "Single condition lens",
          "enum": [
            "breastfeeding",
            "lactation",
            "pregnancy",
            "histamine",
            "mcas",
            "rosacea",
            "hs",
            "allergy",
            "all"
          ],
          "default": "all"
        },
        "lenses": {
          "type": "array",
          "maxItems": 4,
          "items": {
            "type": "string",
            "enum": [
              "breastfeeding",
              "lactation",
              "pregnancy",
              "histamine",
              "mcas",
              "rosacea",
              "hs",
              "allergy"
            ]
          },
          "description": "Multiple condition lenses in one call (anonymous max 2, keyed max 3); wins over `lens` when provided"
        }
      },
      "required": [
        "ingredients"
      ]
    }
  },
  {
    "name": "find_alternatives",
    "title": "Find safer product alternatives",
    "description": "Find 2-3 safer swaps for a flagged product: same-category products that rate good/excellent on Clarity's general food/skincare quality score AND contain no ingredient flagged for the given condition lens. Seed by barcode (preferred — e.g. right after scan_barcode flags something) or product_name. Each alternative carries its score, ingredient-recognition coverage, and human_url. The score is a GENERAL quality score, not a condition verdict — verify a chosen alternative with scan_barcode or check_stack. Food and skincare only (supplement swaps are declined honestly for now).",
    "inputSchema": {
      "type": "object",
      "properties": {
        "barcode": {
          "type": "string",
          "pattern": "^[0-9]{6,14}$",
          "description": "UPC/EAN of the product to swap away from (6-14 digits)"
        },
        "product_name": {
          "type": "string",
          "minLength": 1,
          "description": "Product name to seed from when no barcode is available"
        },
        "lens": {
          "type": "string",
          "description": "Condition lens for the ingredient screen",
          "enum": [
            "breastfeeding",
            "lactation",
            "pregnancy",
            "histamine",
            "mcas",
            "rosacea",
            "hs",
            "allergy",
            "all"
          ],
          "default": "all"
        },
        "count": {
          "type": "integer",
          "minimum": 1,
          "maximum": 3,
          "default": 2,
          "description": "How many alternatives to return (anonymous 1-2; keyed 1-3)"
        }
      },
      "anyOf": [
        {
          "required": [
            "barcode"
          ]
        },
        {
          "required": [
            "product_name"
          ]
        }
      ]
    }
  },
  {
    "name": "strain_lookup",
    "title": "Look up a cannabis or mushroom strain",
    "description": "Look up a cannabis or mushroom species/strain in Clarity's database. Returns verdict, evidence tier, PMID citation, and safety flags.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "species": {
          "type": "string",
          "minLength": 1,
          "description": "Species or strain name, e.g. 'Cannabis sativa' or 'Lion's Mane'"
        }
      },
      "required": [
        "species"
      ]
    }
  },
  {
    "name": "scan_barcode",
    "title": "Scan a product barcode",
    "description": "Look up a product by barcode (Open Food Facts / Open Beauty Facts), match its ingredients against Clarity's database, return which ingredients are flagged for the given condition lens, AND flag any active FDA recall for the product (recall_flag + recalls[], sourced from FDA — verify via source_url). Anonymous calls are read-only: a local-mirror miss may query the public source but does not refresh Clarity's mirror or harvest tokens. An authenticated caller may opt into each bounded side effect with persist_mirror:true and harvest_crosswalk:true.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "barcode": {
          "type": "string",
          "pattern": "^[0-9]{6,14}$",
          "description": "UPC/EAN barcode, 6-14 digits"
        },
        "lens": {
          "type": "string",
          "description": "Condition lens",
          "enum": [
            "breastfeeding",
            "lactation",
            "pregnancy",
            "histamine",
            "mcas",
            "rosacea",
            "hs",
            "allergy",
            "all"
          ],
          "default": "all"
        },
        "persist_mirror": {
          "type": "boolean",
          "description": "Authenticated callers only: explicitly allow one bounded live-result mirror refresh."
        },
        "harvest_crosswalk": {
          "type": "boolean",
          "description": "Authenticated callers only: explicitly allow bounded unmatched-token coverage logging."
        }
      },
      "required": [
        "barcode"
      ]
    }
  },
  {
    "name": "validate_claim",
    "title": "Validate a health claim",
    "description": "Fact-check a free-text health/safety claim against Clarity's human-curated, evidence-graded database. Given a statement (e.g. 'fenugreek is safe while breastfeeding') and a condition lens, returns whether Clarity's curated position supports / contradicts / does-not-cover it, plus any verified citation on file. Anonymous calls never write the review queue. An authenticated caller may explicitly opt into a bounded, redacted review signal with review_consent:true. Do not include personal information. Descriptive — not medical advice.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "statement": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500,
          "description": "The health/safety claim to validate, e.g. 'niacinamide is safe during pregnancy'. Do not include personal information."
        },
        "lens": {
          "type": "string",
          "description": "Condition lens the claim is about",
          "enum": [
            "breastfeeding",
            "lactation",
            "pregnancy",
            "histamine",
            "mcas",
            "rosacea",
            "hs",
            "allergy",
            "all"
          ],
          "default": "all"
        },
        "review_consent": {
          "type": "boolean",
          "description": "Authenticated callers only: explicitly consent to a bounded, redacted uncovered-claim review signal. Ignored for anonymous calls."
        }
      },
      "required": [
        "statement"
      ]
    }
  },
  {
    "name": "check_interaction",
    "title": "Check ingredient interactions",
    "description": "Check Clarity's curated ingredient-to-ingredient interaction database. Give one ingredient to list everything it interacts with (e.g. 'iron'), or two ingredients to check a specific pair (e.g. 'calcium' + 'iron'). Returns interaction_type, severity (Beneficial/Moderate/High), mechanism, clinical_note, source, and whether it affects lactation/infant/absorption. Queries both directions of the pair. Absence of a result is NOT proof of safety — the set is curated and growing. Descriptive with sources, not medical advice.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "ingredient_a": {
          "type": "string",
          "minLength": 1,
          "description": "The ingredient to check, e.g. 'iron' or 'calcium'"
        },
        "ingredient_b": {
          "type": "string",
          "minLength": 1,
          "description": "Optional second ingredient to check a specific pair. Omit to list all interactions for ingredient_a."
        }
      },
      "required": [
        "ingredient_a"
      ]
    }
  },
  {
    "name": "score_product",
    "title": "Score a product",
    "description": "Get Clarity's product quality score by barcode. Returns category-specific scores (food: nutrition/additive/processing/organic; skincare: irritation/allergen/endocrine/condition; supplement: transparency/safety/label_quality/complexity — dose transparency penalizes proprietary blends, safety flags high-risk botanicals) — these are DISTINCT and never merged — plus per-lens fit with match coverage. Always includes data_quality/coverage so a score is never given without its confidence.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "barcode": {
          "type": "string",
          "pattern": "^[0-9]{6,14}$",
          "description": "UPC/EAN barcode, 6-14 digits"
        },
        "category": {
          "type": "string",
          "description": "Product category (omit for auto)",
          "enum": [
            "food",
            "skincare",
            "supplement"
          ]
        },
        "lens": {
          "type": "string",
          "description": "Condition lens for per-lens fit",
          "enum": [
            "breastfeeding",
            "lactation",
            "pregnancy",
            "histamine",
            "mcas",
            "rosacea",
            "hs",
            "allergy",
            "all"
          ]
        }
      },
      "required": [
        "barcode"
      ]
    }
  },
  {
    "name": "check_recall",
    "title": "Check a consumer-product recall",
    "description": "Check whether a consumer product or brand has an FDA/consumer recall on file — supplements, food, cosmetics (NOT medical devices). Query by `brand` (primary), optionally narrow by `product_name`. Returns recall_flag, whether any active Class I (most serious) recall exists, and each matching record with classification, reason, date, status, and a source_url to verify. Recall data has no barcode, so matches are brand/name text matches — confirm via source_url. For medical-DEVICE recalls, use the radar MCP (com.healthai/radar).",
    "inputSchema": {
      "type": "object",
      "properties": {
        "brand": {
          "type": "string",
          "minLength": 1,
          "description": "Brand or manufacturer name, e.g. 'Nature Made' or 'Similac'"
        },
        "product_name": {
          "type": "string",
          "minLength": 1,
          "description": "Optional product name to narrow within the brand, e.g. 'infant formula'"
        }
      },
      "required": [
        "brand"
      ]
    }
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

/** Spec hardening: drop flow-shaped keys a kept tool does not declare. */
function stripFlowKeys(name: string, args: ToolArgs): ToolArgs {
  const tool = TOOL_DEFS.find((t) => t.name === name);
  const props = ((tool?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {};
  const out: ToolArgs = { ...args };
  for (const k of ["answers", "consent", "confirmation", "confirmation_token", "answer", "token"]) {
    if (!(k in props)) delete out[k];
  }
  return out;
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `ingredientlens error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class IngredientlensClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).UPSTREAM_BASE_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "ingredientlens", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: stripFlowKeys(name, args ?? {}) },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): IngredientlensClient {
  return new IngredientlensClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new IngredientlensClient(deps).callTool(name, args);
}
