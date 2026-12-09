export type ApiErrorCode =
  | 'BACKEND_UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'SERVER_ERROR'
  | 'INVALID_RESPONSE';

export class ApiClientError extends Error {
  public readonly code: ApiErrorCode;
  public readonly statusCode: number | null;
  public readonly details?: Array<{ field: string; message: string }>;

  constructor(
    code: ApiErrorCode,
    message: string,
    statusCode: number | null = null,
    details?: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

interface BackendErrorEnvelope {
  status?: string;
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ field: string; message: string }>;
  };
  detail?: unknown;
}

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return DEFAULT_API_BASE_URL;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 8000, headers, ...fetchOptions } = options;
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const controller = new AbortController();
  const timeoutHandle = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      headers: {
        Accept: 'application/json',
        ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      signal: controller.signal,
    });
  } catch (err) {
    globalThis.clearTimeout(timeoutHandle);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    throw new ApiClientError(
      'BACKEND_UNAVAILABLE',
      isAbort
        ? 'The AarogyaPod backend server did not respond in time.'
        : 'Unable to reach the AarogyaPod local backend server.'
    );
  } finally {
    globalThis.clearTimeout(timeoutHandle);
  }

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiClientError(
        response.status >= 500 ? 'SERVER_ERROR' : 'INVALID_RESPONSE',
        `Backend returned HTTP ${response.status}.`,
        response.status
      );
    }
    throw new ApiClientError(
      'INVALID_RESPONSE',
      'Backend returned a non-JSON response.',
      response.status
    );
  }

  if (!response.ok) {
    const errBody = parsed as BackendErrorEnvelope | null;
    const message =
      errBody?.error?.message ||
      (typeof errBody?.detail === 'string' ? errBody.detail : null) ||
      `Backend request failed with HTTP ${response.status}.`;
    const details = Array.isArray(errBody?.error?.details)
      ? errBody.error.details
      : undefined;

    if (response.status === 401) {
      throw new ApiClientError('UNAUTHORIZED', message, 401, details);
    }
    if (response.status === 403) {
      throw new ApiClientError('FORBIDDEN', message, 403, details);
    }
    if (response.status === 404) {
      throw new ApiClientError('NOT_FOUND', message, 404, details);
    }
    if (response.status === 409) {
      throw new ApiClientError('CONFLICT', message, 409, details);
    }
    if (response.status === 422 || response.status === 400) {
      throw new ApiClientError('VALIDATION_ERROR', message, response.status, details);
    }
    throw new ApiClientError('SERVER_ERROR', message, response.status, details);
  }

  return parsed as T;
}
