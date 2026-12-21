/* The one way the adapters reach the network: an injected fetch, so tests and the server choose it. */

export interface FetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
export type FetchLike = (
  url: string,
  init?: {headers?: Record<string, string>; signal?: AbortSignal},
) => Promise<FetchResponse>;

export class FeedError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'FeedError';
    this.status = status;
  }
}

const TIMEOUT_MILLISECONDS = 15_000;

export async function fetchJson(fetch: FetchLike, url: string, headers?: Record<string, string>): Promise<unknown> {
  const response = await fetch(url, {headers, signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS)});
  if (!response.ok) throw new FeedError(`feed answered ${response.status}: ${url}`, response.status);
  return response.json();
}
