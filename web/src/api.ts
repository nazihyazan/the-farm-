import type { Catalog, GameState, RunResponse, UnlockId, UnlockResponse } from './types';

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`The farm server returned an unexpected response (HTTP ${res.status}).`);
  }
}

export async function fetchCatalog(): Promise<Catalog> {
  let res: Response;
  try {
    res = await fetch('/api/catalog');
  } catch {
    throw new Error('Could not reach the farm server. Is it running on port 8787?');
  }
  if (!res.ok) throw new Error(`Could not load the research catalog (HTTP ${res.status}).`);
  return parseJson<Catalog>(res);
}

export async function runProgram(code: string, state: GameState): Promise<RunResponse> {
  let res: Response;
  try {
    res = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, state }),
    });
  } catch {
    return {
      ok: false,
      phase: 'runtime',
      message: 'Could not reach the farm server. Make sure the Rust backend is running.',
    };
  }
  const data = await parseJson<RunResponse | { ok: false; error?: string }>(res);
  if (!res.ok && !('phase' in data)) {
    return {
      ok: false,
      phase: 'runtime',
      message: ('error' in data && data.error) || `The farm server returned HTTP ${res.status}.`,
    };
  }
  return data as RunResponse;
}

export async function purchaseUnlock(tech: UnlockId, state: GameState): Promise<UnlockResponse> {
  let res: Response;
  try {
    res = await fetch('/api/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state, tech }),
    });
  } catch {
    return { ok: false, error: 'Could not reach the farm server to buy that research.' };
  }
  if (!res.ok) {
    return { ok: false, error: `The farm server returned HTTP ${res.status}.` };
  }
  return parseJson<UnlockResponse>(res);
}
