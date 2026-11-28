import {
  AppDatabaseException,
  AuthException,
  NetworkException,
  TimeoutException,
} from './exceptions';

/**
 * classifyError — the presentation-side mapping from a caught (typed) error to
 * the fields a UI needs to render it. The data access THROWS; the component
 * CATCHES and decides the treatment — this helper is that decision in one
 * shared, pure place (used by the screens' demos and any error frame).
 *
 * Severity is a presentation decision, not an error property:
 *   network / timeout / server / database / unknown → critical (blocking)
 *   auth → warning (non-blocking banner)
 *
 * `errorCauseChain` walks the standard `Error.cause` chain (oldest first) —
 * the debugging narrative for logs, replacing the old custom Failure chain.
 */
export const ERROR_KIND = {
  network: 'network',
  server: 'server',
  auth: 'auth',
  database: 'database',
  unknown: 'unknown',
} as const;

export type ErrorKind = (typeof ERROR_KIND)[keyof typeof ERROR_KIND];

export type ErrorSeverity = 'info' | 'warning' | 'critical';

export interface ClassifiedError {
  readonly kind: ErrorKind;
  readonly severity: ErrorSeverity;
  readonly message: string;
}

export function classifyError(e: unknown): ClassifiedError {
  const message = e instanceof Error ? e.message : String(e);

  if (e instanceof TimeoutException || e instanceof NetworkException) {
    return { kind: ERROR_KIND.network, severity: 'critical', message };
  }
  if (e instanceof AuthException) {
    return { kind: ERROR_KIND.auth, severity: 'warning', message };
  }
  if (e instanceof AppDatabaseException) {
    return { kind: ERROR_KIND.database, severity: 'critical', message };
  }
  // ServerException and anything untyped.
  const kind = e instanceof Error && e.name === 'ServerException' ? ERROR_KIND.server : ERROR_KIND.unknown;
  return { kind, severity: 'critical', message };
}

/** Joined multi-line trace of an `Error.cause` chain (oldest cause first). */
export function errorCauseChain(e: unknown): string {
  const parts: string[] = [];
  let current: unknown = e;
  while (current instanceof Error) {
    parts.push(`${current.name}: ${current.message}`);
    current = current.cause;
  }
  return parts.length > 1
    ? `${parts.slice(1).reverse().join('\n  → caused by: ')}\n  → caused by: ${parts[0]}`
    : (parts[0] ?? String(e));
}
