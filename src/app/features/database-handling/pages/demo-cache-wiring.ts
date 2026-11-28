import { Injectable, type Provider, inject } from '@angular/core';
import { NetworkException } from '../../../core/error-handling/exceptions';
import {
  PostsApi,
} from '../../posts/data-access/posts-api';
import {
  PostsDb,
  PostsDbService,
} from '../../posts/data-access/posts-db';
import { PostsService } from '../../posts/data-access/posts.service';
import type { PostDTO } from '../../posts/data-access/post.dto';

/**
 * Component-scoped DI wiring for the Database-handling screen's live demo.
 *
 * Mirrors `posts.providers.ts` (the app-wide `providePosts`) at the demo scale:
 * it binds the {@link PostsApi} contract to a tiny {@link DemoRemoteDataSource}
 * whose online/offline state the demo can toggle, and the {@link PostsDb}
 * contract to the REAL {@link PostsDbService} (Dexie → real IndexedDB in the
 * browser; in-memory fallback when IndexedDB is absent). A component-scoped
 * {@link PostsService} instance is provided so the demo gets its own caching
 * policy + notice signal, wired to THESE bindings.
 *
 * The view component injects only {@link PostsService} (the seam) and the
 * {@link DemoCacheAdmin} helper — it NEVER imports Dexie or knows which engine
 * is live. Those concretes live HERE, in the demo's wiring.
 */

/**
 * DemoRemoteDataSource — a tiny stand-in for the live remote transport. Returns
 * canned {@link PostDTO} posts after a short delay, or throws a typed
 * {@link NetworkException} when the demo flips it "offline". Because it throws a
 * TYPED error, the real PostsService routes it to the cache fallback — the
 * genuine offline-first behaviour.
 */
export class DemoRemoteDataSource extends PostsApi {
  /** Flipped by the demo's "go offline / online" control. */
  offline = false;

  private readonly posts: readonly PostDTO[] = [
    {
      id: 101,
      title: 'Cached post one',
      body: 'Written to IndexedDB through the real PostsDb on a successful fetch.',
    },
    {
      id: 102,
      title: 'Survives the reload',
      body: 'Persisted by Dexie. Reload the page — the rows are still there.',
    },
    {
      id: 103,
      title: 'Served when the network fails',
      body: 'PostsService falls back to this cache and warns the user.',
    },
  ];

  override async getPosts(): Promise<PostDTO[]> {
    await delay(450);
    if (this.offline) {
      // A typed error — PostsService maps it to the cache fallback. The demo
      // view never sees "DexieError" or any engine concept; only posts or a
      // caught exception.
      throw new NetworkException('Demo remote is offline (simulated)');
    }
    return this.posts.map((p) => ({ ...p }));
  }
}

/**
 * DemoCacheAdmin — a view-facing helper that exposes demo-only controls over the
 * SAME {@link PostsDb} the service uses. The view cannot clear the cache
 * through the PostsService seam (the service manages cache lifetime internally —
 * by design), so this admin is the demo's escape hatch for showing the
 * cache-miss path. It deliberately exposes only `clearCache` + an engine
 * readout — NOT the underlying Dexie table.
 */
@Injectable()
export class DemoCacheAdmin {
  private readonly db = inject(PostsDbService);
  private readonly remote = inject(DemoRemoteDataSource);

  /** Human-readable label for which storage engine the real PostsDbService
   * resolved to in THIS environment. IndexedDB is absent in jsdom/SSR, so the
   * app degrades to the in-memory fallback there — same code path. */
  readonly engine: 'IndexedDB (Dexie)' | 'in-memory fallback' =
    typeof indexedDB !== 'undefined'
      ? 'IndexedDB (Dexie)'
      : 'in-memory fallback';

  clearCache(): Promise<void> {
    return this.db.clearPosts();
  }

  goOffline(): void {
    this.remote.offline = true;
  }

  goOnline(): void {
    this.remote.offline = false;
  }

  isOffline(): boolean {
    return this.remote.offline;
  }
}

/**
 * The component-scoped provider set for the demo. Binds {@link PostsApi} to the
 * {@link DemoRemoteDataSource} and {@link PostsDb} to the REAL Dexie-backed
 * {@link PostsDbService}, then provides a fresh component-scoped
 * {@link PostsService} so the demo's fetches (and its notice signal) are wired
 * to THESE bindings. The demo component lists this in its `providers`,
 * overriding the app-wide wiring for its subtree only.
 */
export function provideDemoPosts(): Provider[] {
  return [
    DemoRemoteDataSource,
    { provide: PostsApi, useExisting: DemoRemoteDataSource },
    PostsDbService,
    { provide: PostsDb, useExisting: PostsDbService },
    DemoCacheAdmin,
    // Component-scoped service instance: resolves POSTS_API/POSTS_DB from THIS
    // injector (the demo bindings above), not from the root wiring.
    PostsService,
  ];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
