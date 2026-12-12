import { auditFindings, parseAuditResult, parseAuditSnapshot } from '../src/utils/personalAudit';

type Request = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { setHeader: (name: string, value: string) => void; status: (code: number) => Response; json: (value: unknown) => void };

// Server-only, fail closed. The browser's offline vault token is not server-verifiable.
export function createAuditHandler(env: NodeJS.ProcessEnv, requestFetch: typeof fetch = fetch) {
  const lastRequests = new Map<string, number>();
  return async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    const { OPENAI_API_KEY, ZENOX_AI_MODEL, ZENOX_AI_FIREBASE_API_KEY, ZENOX_AI_ALLOWED_UIDS } = env;
    const allowed = ZENOX_AI_ALLOWED_UIDS?.split(',').map(uid => uid.trim()).filter(Boolean);
    if (!OPENAI_API_KEY || !ZENOX_AI_MODEL || !ZENOX_AI_FIREBASE_API_KEY || !allowed?.length) {
      return res.status(503).json({ error: 'not_configured' });
    }
    const auth = req.headers.authorization;
    if (typeof auth !== 'string' || !auth.startsWith('Bearer ') || auth.length > 8192) return res.status(401).json({ error: 'sign_in' });
    const body = req.body as { snapshot?: unknown; lang?: unknown; consent?: unknown } | undefined;
    const snapshot = parseAuditSnapshot(body?.snapshot);
    if (!snapshot || body?.consent !== true || (body?.lang !== 'vi' && body?.lang !== 'en')) {
      return res.status(400).json({ error: 'invalid_request' });
    }
    try {
      const verified = await requestFetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(ZENOX_AI_FIREBASE_API_KEY), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: auth.slice(7) }),
        signal: AbortSignal.timeout(8000),
      });
      if (!verified.ok) return res.status(401).json({ error: 'sign_in' });
      const account = (await verified.json()).users?.[0];
      if (!account?.localId || account.disabled || !allowed.includes(account.localId)) return res.status(403).json({ error: 'not_allowed' });
      const now = Date.now();
      if (now - (lastRequests.get(account.localId) ?? 0) < 30_000) return res.status(429).json({ error: "rate_limited" });
      lastRequests.set(account.localId, now);
      const codes = auditFindings(snapshot);
      const result = await requestFetch('https://api.openai.com/v1/responses', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + OPENAI_API_KEY },
        signal: AbortSignal.timeout(22000),
        body: JSON.stringify({
          model: ZENOX_AI_MODEL, store: false, max_output_tokens: 700, tools: [],
          instructions: 'You are Zenox’s diary review assistant. Only interpret the supplied numeric snapshot and allowed finding codes. No external sources, invented facts, medical or nutrition advice, calorie or weight goals, body evaluation, exercise prescriptions, or claims of skipped workouts. Missing records are unknown, not failures. Identify actionable record quality or scheduling issues; be supportive and concise. Prioritize up to four supplied codes. Write a short plain text summary in the requested language, under 400 characters, without health prescriptions or unverified numbers.',
          input: JSON.stringify({ snapshot, codes, language: body.lang }),
          text: { format: { type: 'json_schema', name: 'zenox_audit', strict: true, schema: {
            type: 'object', additionalProperties: false, required: ['summary', 'priorities'],
            properties: { summary: { type: 'string' }, priorities: { type: 'array', items: { type: 'string', enum: codes.length ? codes : ['none'] } } },
          } } },
        }),
      });
      if (!result.ok) return res.status(502).json({ error: 'model_unavailable' });
      const response = await result.json();
      if (response.status !== 'completed') return res.status(502).json({ error: 'model_unavailable' });
      const output = response.output?.flatMap((item: any) => item.type === 'message' ? item.content || [] : []).find((item: any) => item.type === 'output_text')?.text;
      if (typeof output !== 'string') return res.status(502).json({ error: 'model_unavailable' });
      const parsed = parseAuditResult(JSON.parse(output), codes);
      if (!parsed) return res.status(502).json({ error: 'invalid_model_response' });
      return res.status(200).json(parsed);
    } catch {
      // Do not log diary content, credentials or provider errors.
      return res.status(502).json({ error: 'model_unavailable' });
    }
  };
}
export default createAuditHandler(process.env);
