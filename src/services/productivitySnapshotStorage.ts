import { sha256HexFallback } from './zenoxAuth';

const chunkSize = 180_000;
const chunkPrefix = 'snapshot-part-';
const chunkPattern = /^snapshot-part-[a-f0-9]{64}$/;

interface SnapshotDocument {
  updatedAt: number;
  data?: Record<string, unknown>;
  parts?: string[];
}

async function snapshotPartId(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const digest = globalThis.crypto?.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    : sha256HexFallback(bytes);
  return chunkPrefix + digest;
}

export async function buildSnapshotDocuments(
  data: Record<string, unknown>, updatedAt: number,
): Promise<{ root: SnapshotDocument; chunks: Map<string, { content: string }> }> {
  const json = JSON.stringify(data);
  const chunks = new Map<string, { content: string }>();
  if (json.length <= chunkSize) return { root: { updatedAt, data }, chunks };

  const parts: string[] = [];
  for (let start = 0; start < json.length;) {
    let end = Math.min(start + chunkSize, json.length);
    const last = json.charCodeAt(end - 1);
    if (end < json.length && last >= 0xd800 && last <= 0xdbff) end--;
    const content = json.slice(start, end);
    const id = await snapshotPartId(content);
    chunks.set(id, { content });
    parts.push(id);
    start = end;
  }
  return { root: { updatedAt, parts }, chunks };
}

export async function readSnapshotDocument(
  root: Record<string, unknown> | null | undefined,
  readChunk: (id: string) => Promise<Record<string, unknown> | null | undefined>,
): Promise<{ data: Record<string, unknown>; updatedAt: number } | null> {
  if (!root || typeof root.updatedAt !== 'number') return null;
  let data = root.data;
  if (root.parts !== undefined) {
    if (!Array.isArray(root.parts) || !root.parts.length ||
      !root.parts.every((id) => typeof id === 'string' && chunkPattern.test(id))) {
      throw new Error('Invalid productivity snapshot manifest.');
    }
    const contents: string[] = [];
    for (let start = 0; start < root.parts.length; start += 8) {
      const chunks = await Promise.all(root.parts.slice(start, start + 8).map(async (id) => {
        const chunk = await readChunk(id);
        if (typeof chunk?.content !== 'string') throw new Error('A productivity snapshot part is missing.');
        if (await snapshotPartId(chunk.content) !== id) throw new Error('A productivity snapshot part has invalid content.');
        return chunk.content;
      }));
      contents.push(...chunks);
    }
    data = JSON.parse(contents.join('')) as unknown;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return { data: data as Record<string, unknown>, updatedAt: root.updatedAt };
}
