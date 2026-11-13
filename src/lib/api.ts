/**
 * Where the SPA sends `/api/...` requests.
 * - If `VITE_API_BASE_URL` is set at build time, that origin is used (e.g. `https://api.buildesk.ae`).
 * - **Dev (browser):** defaults to `http://localhost:4000`.
 * - **Production web without env:** uses same-origin (`""`) so `/api/users` hits the host that served the SPA.
 * - **Capacitor Android:** same-origin is not the API. Production/native builds **must** set
 *   `VITE_API_BASE_URL` to an absolute `https://…` URL (never `localhost` in a distributed APK).
 */
function resolveApiBaseUrl(): string {
  const env = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (env != null && String(env).trim() !== "") {
    return String(env).replace(/\/$/, "");
  }
  // Capacitor WebView has no useful same-origin API — require explicit base in native builds.
  const isNative =
    typeof window !== "undefined" &&
    Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
  if (isNative) {
    console.error(
      "[api] VITE_API_BASE_URL is missing in the native app. Set it to your HTTPS API (e.g. https://api.buildesk.ae) when building the Android web bundle.",
    );
    return "";
  }
  if (import.meta.env.DEV) {
    return "http://localhost:4000";
  }
  return "";
}

export const API_BASE_URL = resolveApiBaseUrl();

/**
 * Builds an absolute API URL. If `VITE_API_BASE_URL` already ends with `/api` (common when the
 * API is mounted at `https://host/api`), do not duplicate `/api` when `path` starts with `/api/…`.
 */
/** Same rules as `apiUrl`, but for an arbitrary origin (used for integration fallbacks). */
export function apiUrlWithBase(baseUrl: string, path: string): string {
  let normalized = path.startsWith("/") ? path : `/${path}`;
  const base = baseUrl.replace(/\/$/, "");
  if (base.endsWith("/api") && normalized.startsWith("/api")) {
    normalized = normalized.slice(4) || "/";
    if (!normalized.startsWith("/")) normalized = `/${normalized}`;
  }
  return `${base}${normalized}`;
}

export function apiUrl(path: string): string {
  return apiUrlWithBase(API_BASE_URL, path);
}

/** WebSocket URL for realtime sync — prefers API host so Android/Capacitor works. */
export function realtimeWsUrl(): string {
  if (API_BASE_URL) {
    try {
      const u = new URL(API_BASE_URL);
      const wsProto = u.protocol === "https:" ? "wss:" : "ws:";
      return `${wsProto}//${u.host}/ws`;
    } catch {
      /* fall through */
    }
  }
  if (typeof window === "undefined") return "ws://localhost:4000/ws";
  const { protocol, host } = window.location;
  const wsProto = protocol === "https:" ? "wss:" : "ws:";
  // capacitor:// or https://localhost in WebView without API_BASE_URL cannot reach the API WS.
  if (protocol.startsWith("http")) {
    return `${wsProto}//${host}/ws`;
  }
  return "wss://api.buildesk.ae/ws";
}

function toApiPath(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized.startsWith("/api")) return normalized;
  return `/api${normalized}`;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    let message = text || res.statusText;
    try {
      const j = JSON.parse(text) as { error?: string; message?: string };
      message = j.error || j.message || message;
    } catch {
      /* use raw text */
    }
    throw new Error(message || `HTTP ${res.status}`);
  }
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

/**
 * Typed REST helpers — paths are relative to `/api` (e.g. `'/proposals'`, `'/deals'`).
 */
export const api = {
  get: async <T>(path: string): Promise<T> => {
    const res = await fetch(apiUrl(toApiPath(path)));
    return parseResponse<T>(res);
  },
  post: async <T>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(apiUrl(toApiPath(path)), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    return parseResponse<T>(res);
  },
  put: async <T>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(apiUrl(toApiPath(path)), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    return parseResponse<T>(res);
  },
  patch: async <T>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(apiUrl(toApiPath(path)), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    return parseResponse<T>(res);
  },
  delete: async <T>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(apiUrl(toApiPath(path)), {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return parseResponse<T>(res);
  },
};
