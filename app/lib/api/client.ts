/**
 * The single axios instance every admin call goes through.
 *
 * Adapted from the website's client, with the one difference that matters:
 * this one sends a credential. The request interceptor attaches whatever token
 * the signed-in lead currently holds, so no call site ever handles a header,
 * and a renewed token takes effect everywhere at once.
 */
import axios, { AxiosError, AxiosHeaders, type AxiosInstance } from "axios";
import { getAuthToken, reportUnauthorized } from "./tokenStore";
import type { ApiErrorBody } from "./types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? ""
).replace(/\/+$/, "");

export const GOOGLE_CLIENT_ID = (
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ""
).trim();

export function isApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

export function isGoogleConfigured(): boolean {
  return GOOGLE_CLIENT_ID.length > 0;
}

/** The path that checks a credential. Excluded from the 401 handling below. */
const AUTH_CHECK_PATH = "/auth/me";

export class ApiError extends Error {
  readonly status: number;
  readonly details?: { path: string; message: string }[];
  /** True when the request never got an answer: offline, DNS, CORS, timeout. */
  readonly isNetworkError: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      details?: { path: string; message: string }[];
      isNetworkError?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status ?? 0;
    if (options.details) this.details = options.details;
    this.isNetworkError = options.isNetworkError ?? false;
  }

  /** Field-level messages flattened for display next to a form. */
  get fieldSummary(): string {
    if (!this.details?.length) return this.message;
    return this.details
      .map((detail) => `${detail.path}: ${detail.message}`)
      .join("; ");
  }

  /** The address was fine, the account simply is not on the admin list. */
  get isForbidden(): boolean {
    return this.status === 403;
  }
}

const TIMEOUT_MS = 20_000;

function createClient(): AxiosInstance {
  const instance = axios.create({
    baseURL: API_BASE_URL,
    timeout: TIMEOUT_MS,
    headers: { Accept: "application/json" },
    /**
     * No cookies, by design. The credential is a bearer token in a header, so
     * nothing rides along on its own — which also means a cross-site request
     * cannot borrow this session the way it could a cookie.
     */
    withCredentials: false,
  });

  instance.interceptors.request.use((config) => {
    const token = getAuthToken();

    // Do not overwrite an Authorization already set by the caller: the
    // sign-in check sends a token that is not in the store yet.
    const headers = AxiosHeaders.from(config.headers);
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    config.headers = headers;

    return config;
  });

  instance.interceptors.response.use(
    (response) => response,
    (error: unknown) => {
      const apiError = toApiError(error);

      /**
       * A 401 means the token was rejected — almost always because an hour
       * passed and it expired mid-session. Tell the auth layer so it can ask
       * Google for a fresh one before the lead notices.
       *
       * A 403 is left alone: that token is valid and the address is simply not
       * on the list, so renewing it would change nothing and loop.
       */
      if (apiError.status === 401 && !isAuthCheck(error)) {
        // TEMPORARY DIAGNOSTIC — remove once the sign-in bounce is understood.
        if (process.env.NODE_ENV !== "production") {
          const url = axios.isAxiosError(error) ? error.config?.url : undefined;
          const sent = axios.isAxiosError(error)
            ? Boolean(
                AxiosHeaders.from(error.config?.headers).get("Authorization"),
              )
            : false;
          console.warn(
            `[auth-debug] 401 from ${url ?? "(unknown url)"} — header sent: ${sent}, token in store: ${Boolean(getAuthToken())}`,
          );
        }
        reportUnauthorized();
      }

      return Promise.reject(apiError);
    },
  );

  return instance;
}

function isAuthCheck(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  return (error.config?.url ?? "").startsWith(AUTH_CHECK_PATH);
}

function toApiError(error: unknown): ApiError {
  if (!axios.isAxiosError(error)) {
    return error instanceof ApiError
      ? error
      : new ApiError(
          error instanceof Error ? error.message : "Unexpected error.",
        );
  }

  const axiosError = error as AxiosError<ApiErrorBody>;

  if (axiosError.code === "ECONNABORTED" || axiosError.code === "ETIMEDOUT") {
    return new ApiError("The API took too long to respond.", {
      isNetworkError: true,
    });
  }

  if (!axiosError.response) {
    /**
     * No response at all. In a browser this is also what a CORS rejection
     * looks like, and for a dashboard that is the likelier cause — a new
     * deployment whose origin is not yet in the API's CORS_ORIGINS fails
     * exactly like this, so the message says so.
     */
    return new ApiError(
      `Could not reach the API at ${API_BASE_URL || "(unset)"}. It may be offline, or this origin may not be in its CORS_ORIGINS.`,
      { isNetworkError: true },
    );
  }

  const { status, data } = axiosError.response;
  const message =
    typeof data?.error === "string" && data.error.length > 0
      ? data.error
      : `Request failed (${status}).`;

  return new ApiError(message, {
    status,
    ...(data?.details ? { details: data.details } : {}),
  });
}

export const api = createClient();
