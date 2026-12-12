# Zenox diary review (optional AI)

The dashboard's review panel works locally without an AI configuration. Its selected period covers 7, 14 or 30 completed calendar days; today's overdue tasks and explicitly dated same-day overlapping calendar intervals are separate. Missing records are not missing activities. Legacy attendance-only workouts are not used to infer lifting performance.

The optional language-model request is initiated by the user's explicit **Consent & run AI review** button. Previewing the numeric snapshot makes no network request. Only daily counts and coverage flags, plus current overdue and overlap counts, may reach the selected provider (Gemini or OpenAI). The server reconstructs that allowlisted schema, does not forward notes, identifiers, names, photographs, specific weight or food values, login credentials, or arbitrary prompts, and supplies no browsing tools. It asks the model for a concise review and ranking of known finding codes. Model output is advisory and never writes or edits records. For OpenAI the server requests `store: false`; Gemini uses its generateContent API. Neither is a guarantee of zero provider retention. Review current provider data controls before enabling.

## Enable on Vercel (owner only)
Set these **server-side environment variables** in the Zenox project's Vercel dashboard, not in the public repository or Vite client:
- `ZENOX_AI_PROVIDER=gemini`: select Google Gemini (legacy OpenAI is supported with `openai`).
- `GEMINI_API_KEY`: **newly generated** Gemini API secret; revoke any key exposed in chat.
- `ZENOX_AI_MODEL`: a Gemini model available to the project supporting JSON structured output, e.g. `gemini-3.8-flash`.
- `ZENOX_AI_GEMINI_PAID_CONFIRMED=true` and `ZENOX_AI_GEMINI_ADULT_ONLY=true`: owner attests a billing-enabled Gemini project and adult-only allowlisted accounts. Set only if true; these are safeguards, not automatic verification. Do not send personal diary data to unpaid Gemini services. Google requires 18+ use and adult-only API clients.
- For legacy OpenAI, instead set `ZENOX_AI_PROVIDER=openai`, `OPENAI_API_KEY` and the OpenAI model name.
- `ZENOX_AI_FIREBASE_API_KEY`: web API key for the same Firebase project used by Zenox authentication.
- `ZENOX_AI_ALLOWED_UIDS`: comma-separated verified Firebase user IDs permitted to call the paid API.

The endpoint fails closed if any value is missing. Local vault-only sessions cannot authenticate to the paid endpoint. The Firebase ID token is verified by Firebase, not forwarded to the model provider. Account allowlisting, bounded input/output and a best-effort per-instance cooldown reduce misuse; configure provider spending controls and production rate limiting before expanding access. Redeploy after setting variables. Test with synthetic logs first; never add real keys to source or paste keys into chat. To disable, remove the model or API key and redeploy.

Gemini references: https://ai.google.dev/gemini-api/docs/api-key, https://ai.google.dev/api/generate-content, https://ai.google.dev/gemini-api/terms.

References: https://developers.openai.com/api/docs/quickstart and https://developers.openai.com/api/docs/guides/structured-outputs; https://firebase.google.com/docs/reference/rest/auth.

## Chat and history
Open **Zenox AI → Mở chat** on the dashboard. Conversations are stored separately by account on the current browser/device (not synced to the cloud), including unanswered questions if a request fails. A new chat preserves the previous one; delete individual conversations using the in-app confirmation. Limits: 20 threads, 100 messages per thread; no automatic history eviction. A local review is explicitly marked as non-AI.

When the user presses Send, the request contains the same numeric diary snapshot, the typed question, and up to six preceding successful model-chat messages (each bounded to 1,000 characters). The exact payload can be previewed. Local review messages and failed questions are excluded from context. Do not type secrets or personal identifiers into chat. The same server configuration, verified account allowlist and consent controls apply. No external search tools are enabled.

A read-only GET to the endpoint reports only the selected provider and whether configuration is present; it sends no diary content and never exposes a key. POST rejects provider mismatches to prevent accidental transmission after a provider switch.

## Free-only Gemini 3.6 Flash
For a user who wants no paid API, use a Google project with free API quota and **no active billing**. Set server variables `ZENOX_AI_PROVIDER=gemini`, `GEMINI_API_KEY` (new secret), `ZENOX_AI_MODEL=gemini-3.6-flash`, `ZENOX_AI_GEMINI_MODE=free`, `ZENOX_AI_GEMINI_FREE_CONFIRMED=true` (owner attests an unbilled project), `ZENOX_AI_GEMINI_ADULT_ONLY=true` (adult-only allowlist), and the existing Firebase web key and allowed UID. Do not set the paid confirmation flag just to bypass the privacy guard.

**Free mode does not send personal diary values, questions, or conversation history to Google.** It computes factual topic summaries on-device; the Gemini request contains only a fixed public software-help prompt and language. The result is prominently labeled generic, not a personalized model answer. The server rejects any extra payload fields in free mode. No automatic paid fallback, no search tools, no automatic billing setup. Free quota and model availability are subject to the provider; if exhausted, local review remains usable. See https://ai.google.dev/gemini-api/terms and https://ai.google.dev/gemini-api/docs/pricing.

## On-device Zenox chat

The chat dialog now uses Qwen 2.5 0.5B Instruct via the pinned WebLLM runtime. Tap **Bật AI local** to load it into a dedicated Web Worker. The first load downloads public model weights and a WebGPU WebAssembly runtime from the model publisher; the model cache is managed by the browser. A WebGPU adapter is required. The browser selects FP16 if supported, otherwise FP32. Expect roughly 1 GB GPU memory (model weight download is about 278 MB for the FP32 quantized model, plus runtime/tokenizer files). Device support, available memory and download speed vary. Closing chat or turning AI off releases the worker; later loads may reuse cached assets.

The local model receives the latest question, a bounded local chat history, matched dated Zenox records, and a compact recent diary context, all on-device. Its input is token-budgeted to fit the model context. No assistant API requests or diary transmission occur in this chat flow. The model has no search or tools. Answers stream locally, and the separately displayed matched record evidence is stored with the conversation. The small model may make mistakes; use evidence for verification. If model loading/inference fails or the device lacks WebGPU, the deterministic record lookup still works, explicitly labeled as such. The separate dashboard review endpoint retains its existing Gemini configuration.
