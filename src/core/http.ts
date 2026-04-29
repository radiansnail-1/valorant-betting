export interface FetchJsonOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export async function fetchText(url: string, options: FetchJsonOptions = {}): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

  try {
    const init: RequestInit = { signal: controller.signal };
    if (options.headers) {
      init.headers = options.headers;
    }

    const response = await fetch(url, init);

    if (!response.ok) {
      throw new Error(`request failed: ${response.status} ${response.statusText}`);
    }

    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  return JSON.parse(await fetchText(url, options)) as T;
}
