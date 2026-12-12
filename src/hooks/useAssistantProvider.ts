import { useEffect, useState } from 'react';

export type AssistantProvider = 'gemini' | 'openai';
export type AssistantStatus = { provider: AssistantProvider | null; configured: boolean; mode?: 'free' };
export function useAssistantProvider(active: boolean) {
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    setStatus(null);
    fetch('/api/personal-audit', { method: 'GET', cache: 'no-store', signal: abort.signal })
      .then(async response => {
        if (!response.ok) throw Error('status unavailable');
        const value = await response.json();
        if (value.provider !== 'gemini' && value.provider !== 'openai') throw Error('provider unavailable');
        setStatus({ provider: value.provider, configured: value.configured === true, ...(value.mode === 'free' && value.provider === 'gemini' ? { mode: 'free' as const } : {}) });
      })
      .catch(() => { if (!abort.signal.aborted) setStatus({ provider: null, configured: false }); });
    return () => abort.abort();
  }, [active]);
  return status;
}

export function providerName(provider: AssistantProvider | null | undefined) {
  return provider === 'gemini' ? 'Google Gemini' : provider === 'openai' ? 'OpenAI' : 'AI';
}
