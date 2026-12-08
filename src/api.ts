import { useEffect, useState } from "react";

export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new RequestError("Could not reach MyLibrary. Try again.", 0);
  }
  if (response.status === 401) window.location.replace("/login");
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new RequestError(body?.error ?? "Could not complete the request. Try again.", response.status);
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export function errorMessage(error: unknown) {
  return error instanceof RequestError ? error.message : "Could not complete the request. Try again.";
}

export function useResource<T>(path: string, revision = 0) {
  const [result, setResult] = useState<{ data: T } | { error: unknown } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void request<T>(path, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setResult({ data }); },
      (error: unknown) => { if (!controller.signal.aborted) setResult({ error }); },
    );
    return () => controller.abort();
  }, [path, revision]);
  return result;
}
