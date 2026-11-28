import type { HttpErrorResponse } from '@angular/common/http';
import {
  AppDatabaseException,
  AppException,
  AuthException,
  NetworkException,
  ServerException,
  TimeoutException,
} from './exceptions';

/**
 * HTTP error mapping — the single source of truth for converting Angular's
 * engine errors into the app's typed exceptions. Both the retry interceptor
 * (on exhausted retries) and the posts data-access services funnel thrown
 * values through here, so callers only ever catch typed exceptions.
 *
 *   status 0   → NetworkException   (no response / connectivity / cert / DNS)
 *   408        → TimeoutException
 *   401 / 403  → AuthException
 *   5xx        → ServerException
 *   anything else with a status → ServerException (the server answered)
 *
 * `HttpErrorResponse` is imported type-only so this module stays runtime-free
 * of Angular and unit-testable in plain vitest.
 */

/** Convert any thrown value into a typed AppException (idempotent if already one). */
export function toAppException(error: unknown): AppException {
  if (error instanceof AppException) return error;

  // Angular HttpClient surfaces non-2xx and network failures as HttpErrorResponse.
  if (isHttpErrorResponse(error)) return httpErrorToException(error);

  if (error instanceof TypeError) {
    // fetch()/network failures can surface as TypeError ("Failed to fetch").
    return new NetworkException(error.message, { cause: error });
  }
  if (error instanceof SyntaxError) {
    return new ServerException('Invalid response format', { cause: error });
  }

  return new ServerException('Unexpected error', { cause: error });
}

/**
 * Map an Angular `HttpErrorResponse` to a typed AppException. Used by
 * `toAppException` and by the retry interceptor (which converts an exhausted
 * transient error before re-throwing).
 */
export function httpErrorToException(e: HttpErrorResponse): AppException {
  const status = e.status;

  if (status === 0) {
    return new NetworkException(e.message || 'Network error', { cause: e });
  }
  if (status === 408) {
    return new TimeoutException('Request timed out', { cause: e });
  }
  if (status === 401 || status === 403) {
    return new AuthException(`Authentication failed (${status})`, { cause: e });
  }
  if (status >= 500 && status <= 599) {
    return new ServerException(serverMessage(e) ?? `Server returned ${status}`, {
      cause: e,
    });
  }

  // Any other status: the server answered, so surface as a ServerException
  // carrying the body's message if we can find one.
  return new ServerException(serverMessage(e) ?? `Server returned ${status}`, {
    cause: e,
  });
}

/** Best-effort extraction of a server-provided message from the response body. */
function serverMessage(e: HttpErrorResponse): string | undefined {
  const data: unknown = e.error;
  if (typeof data === 'object' && data !== null) {
    const raw = (data as Record<string, unknown>)['message'];
    if (typeof raw === 'string') return raw;
  }
  return undefined;
}

/** Structural runtime test for an Angular HttpErrorResponse (no runtime import). */
function isHttpErrorResponse(value: unknown): value is HttpErrorResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    typeof (value as { status: unknown }).status === 'number' &&
    'name' in value &&
    (value as { name: unknown }).name === 'HttpErrorResponse'
  );
}
