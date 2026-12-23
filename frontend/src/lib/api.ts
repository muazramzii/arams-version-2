/**
 * Typed API client.
 *
 * The backend returns one envelope for success ({ data, meta }) and one for
 * failure (RFC 7807-ish: { title, status, detail, errors }). Both are handled
 * here so no component has to guess at the shape.
 */

const BASE_URL = import.meta.env.VITE_API_URL ?? "/api/v1";
const TOKEN_KEY = "arams.token";

export class ApiError extends Error {
  // Declared explicitly rather than as constructor parameter properties:
  // the build runs with `erasableSyntaxOnly`, which disallows that shorthand.
  readonly status: number;
  readonly title: string;
  readonly detail: string;
  /** Field-level validation messages, keyed by input name. */
  readonly errors?: Record<string, string[]>;
  /** Finds this failure in the server log. Sent with server errors only. */
  readonly requestId?: string;

  constructor(
    status: number,
    title: string,
    detail: string,
    errors?: Record<string, string[]>,
    requestId?: string,
  ) {
    super(detail || title);
    this.name = "ApiError";
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.errors = errors;
    this.requestId = requestId;
  }

  /** First message for a given field, for inline form feedback. */
  fieldError(field: string): string | undefined {
    return this.errors?.[field]?.[0];
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** Fired when the server no longer accepts the session. AuthProvider listens. */
export const SESSION_ENDED = "arams:session-ended";

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
};

async function send(path: string, { method = "GET", body, query }: RequestOptions, accept: string) {
  const url = new URL(`${BASE_URL}${path}`, window.location.origin);
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });

  const token = tokenStore.get();
  const isForm = body instanceof FormData;

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers: {
        Accept: accept,
        // The browser sets the boundary itself for a file upload.
        ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "No connection", "ARAMS could not be reached. Check your connection, then try again.");
  }

  if (response.ok) return response;

  const isJson = response.headers.get("content-type")?.includes("json");
  const payload = isJson ? await response.json() : null;

  // A revoked or expired token must not leave the page looking signed in.
  if (response.status === 401 && token) {
    tokenStore.clear();
    window.dispatchEvent(new Event(SESSION_ENDED));
  }

  throw new ApiError(
    response.status,
    payload?.title ?? "Request failed",
    payload?.detail ?? "ARAMS could not complete that request. Try again in a moment.",
    payload?.errors,
    payload?.request_id,
  );
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options, "application/json");
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export const api = {
  get: <T>(path: string, query?: RequestOptions["query"]) => request<T>(path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  delete: <T>(path: string, body?: unknown) => request<T>(path, { method: "DELETE", body }),
  /** Reports and photos come back as a file, not JSON. */
  download: async (path: string) => (await send(path, {}, "*/*")).blob(),
};
