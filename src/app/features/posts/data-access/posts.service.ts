import { inject, Injectable, signal } from '@angular/core';
import { Logger } from '../../../core/config/logger';
import { AppDatabaseException } from '../../../core/error-handling/exceptions';
import { dtoToPost, type PostDTO } from './post.dto';
import { PostsApi } from './posts-api';
import { PostsDb } from './posts-db';
import type { Post } from '../domain/post';

/**
 * PostsService — the one data-access service screens inject for posts.
 * `providedIn: 'root'` (a singleton), yet demos can re-provide it at component
 * level to get a fresh instance wired to their own POSTS_API/POSTS_DB bindings
 * — hierarchical DI does the rest.
 *
 * Caching policy lives HERE (not in the UI, not in a separate orchestrator):
 *
 *   1. Fetch from POSTS_API (HttpClient through the app's interceptors).
 *   2. Write through to POSTS_DB (best-effort; a cache-write failure is only
 *      logged, never surfaced).
 *   3. On any fetch failure, fall back to the cache:
 *        - cache hit  → cached posts + a non-blocking `notice` (stale data)
 *        - cache miss → the original typed error is re-thrown (blocking)
 *        - cache read fails → AppDatabaseException chained on the upstream
 *          error via the standard `Error.cause` (blocking)
 *
 * Errors are THROWN as typed AppExceptions — components catch them and decide
 * the presentation themselves; there is no Result envelope to unwrap.
 */
@Injectable({ providedIn: 'root' })
export class PostsService {
  private readonly api = inject(PostsApi);
  private readonly db = inject(PostsDb);
  private readonly logger = inject(Logger);

  /** Non-blocking notice describing the most recent getPosts() call, or null.
   *  Set when the cache had to serve stale data; cleared at the start of every
   *  call. Read it right after the call resolves. */
  readonly notice = signal<string | null>(null);

  async getPosts(): Promise<Post[]> {
    this.notice.set(null);

    let dtos: PostDTO[];
    try {
      dtos = await this.api.getPosts();
    } catch (e) {
      return await this.serveFromCache(e);
    }

    try {
      await this.db.insertPosts(dtos);
    } catch (e) {
      this.logger.warning('Failed to cache posts', e);
    }
    return dtos.map(dtoToPost);
  }

  /** Cache fallback shared by every upstream failure path. */
  private async serveFromCache(upstream: unknown): Promise<Post[]> {
    this.logger.warning(
      `Remote fetch failed (${describeError(upstream)}), falling back to cache`,
    );

    let cached: PostDTO[];
    try {
      cached = await this.db.getPosts();
    } catch (cacheError) {
      const chained = new AppDatabaseException(
        'Cache fallback failed after a fetch error',
        { cause: upstream instanceof Error ? upstream : cacheError },
      );
      this.logger.error(
        `Cache fallback also failed:\n${causeChain(chained)}`,
        chained,
      );
      throw chained;
    }

    if (cached.length === 0) {
      // Nothing cached — surface the original upstream error (blocking).
      throw upstream;
    }

    this.notice.set(
      'Showing posts from the cache — the live fetch just failed.',
    );
    return cached.map(dtoToPost);
  }
}

/** Human-readable one-liner for an unknown caught value (log/teaching use). */
function describeError(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

/** Multi-line trace of an Error.cause chain, oldest first. */
function causeChain(e: unknown): string {
  const parts: string[] = [];
  let current: unknown = e;
  while (current instanceof Error) {
    parts.push(`${current.name}: ${current.message}`);
    current = current.cause;
  }
  if (current !== undefined && current !== null) {
    parts.push(String(current));
  }
  return parts.join('\n  → caused by: ');
}
