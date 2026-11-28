import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { ShowError } from '../../../shared/components/show-error/show-error';
import {
  classifyError,
  type ClassifiedError,
} from '../../../core/error-handling/classify';
import { PostsService } from '../../posts/data-access/posts.service';
import type { Post } from '../../posts/domain/post';
import { provideDemoPosts, DemoCacheAdmin } from './demo-cache-wiring';

/**
 * CacheDemo — the CENTERPIECE of the Database-handling screen.
 *
 * Reads and writes the local store through the REAL data access: it injects the
 * component-scoped {@link PostsService}, which (via {@link provideDemoPosts})
 * is wired to the REAL {@link PostsDbService} (Dexie + real IndexedDB in the
 * browser; in-memory fallback when IndexedDB is absent) and a demo remote whose
 * connectivity the demo toggles. The view never imports Dexie or a DAO.
 *
 * The demo walks all four quadrants of the offline-first matrix:
 *   1. online + fetch  → remote 200, write-through to IndexedDB.
 *   2. online + fetch again → cache refreshed.
 *   3. offline + fetch (cache warm) → cache fallback, posts served WITH a
 *      non-blocking notice (the data survived in IndexedDB).
 *   4. offline + fetch (cache empty) → the typed error re-thrown (blocking).
 *
 * The {@link DemoCacheAdmin} exposes the demo-only controls (go offline/online,
 * clear cache, engine readout) over the SAME store — without leaking Dexie.
 */
type DemoStatus = 'idle' | 'loading' | 'success' | 'error';

interface DemoState {
  readonly status: DemoStatus;
  readonly posts: readonly Post[];
  /** Non-blocking notice set by PostsService when it served stale cache. */
  readonly notice: string | null;
  /** Classified error from the last failed fetch (rendered blocking). */
  readonly error: ClassifiedError | null;
}

@Component({
  selector: 'app-database-cache-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ShowError],
  providers: provideDemoPosts(),
  template: `
    <div class="demo">
      <div class="controls">
        <span class="engine">
          storage engine: <code>{{ admin.engine }}</code>
        </span>

        <button
          type="button"
          class="btn primary"
          (click)="fetch()"
          [disabled]="state().status === 'loading'"
        >
          ↻ fetch posts (through the seam)
        </button>

        <button
          type="button"
          class="btn"
          (click)="toggleConnectivity()"
          [class.is-offline]="offline()"
        >
          {{ offline() ? '● offline' : '○ online' }}
        </button>

        <button type="button" class="btn" (click)="clearCache()">
          clear cache
        </button>
      </div>

      <p class="hint">
        Every fetch calls
        <code>inject(PostsService).getPosts()</code> — never a Dexie import in
        the view. The service decides remote-vs-cache.
      </p>

      @switch (state().status) {
        @case ('loading') {
          <p class="status loading" data-testid="cache-loading">
            <span class="spinner" aria-hidden="true"></span>
            Routing through PostsService → POSTS_DB (Dexie)…
          </p>
        }
        @case ('error') {
          <div class="err-frame" data-testid="cache-error">
            <ui-show-error
              [message]="state().error?.message ?? 'Unknown error'"
              [severity]="state().error?.severity ?? 'critical'"
              [kind]="state().error?.kind ?? 'unknown'"
              (retry)="fetch()"
            />
          </div>
        }
        @case ('success') {
          @if (state().notice; as notice) {
            <p class="status warning" data-testid="cache-warning">
              ⚠ {{ notice }} (non-blocking — served stale data from IndexedDB).
            </p>
          } @else {
            <p class="status ok" data-testid="cache-fresh">
              ✓ Fetched fresh from the remote and wrote through to the cache via
              the real PostsDb (Dexie).
            </p>
          }
          @if (state().posts.length === 0) {
            <p class="status empty">No posts returned.</p>
          } @else {
            <ul class="posts" data-testid="cache-list">
              @for (p of state().posts; track p.id) {
                <li class="post">
                  <p class="title">{{ p.title }}</p>
                  <p class="body">{{ p.body }}</p>
                </li>
              }
            </ul>
          }
          <p class="summary">
            {{ state().posts.length }} post(s) ·
            @if (state().notice) {
              <span class="badge">served from cache</span>
            } @else {
              <span class="badge">fresh</span>
            }
          </p>
        }
        @default {
          <p class="status idle">
            Press <em>fetch posts</em>. Then flip <em>offline</em> and fetch
            again — the cache survives in IndexedDB and is served with a notice.
            Clear the cache while offline to see the blocking cache-miss error.
          </p>
        }
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .demo {
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
      }
      .controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-xs);
      }
      .engine {
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .engine code {
        font-family: var(--font-mono);
        color: var(--color-on-surface);
      }
      .btn {
        padding: var(--space-xxs) var(--space-sm);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--color-on-surface-variant);
        font-size: var(--text-caption);
        cursor: pointer;
      }
      .btn:hover {
        background: var(--color-surface-variant);
      }
      .btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      .btn.primary {
        border-color: var(--color-primary);
        color: var(--color-primary);
      }
      .btn.is-offline {
        border-color: var(--color-error);
        color: var(--color-error);
      }
      .hint {
        margin: 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .hint code {
        font-family: var(--font-mono);
      }
      .status {
        margin: 0;
        padding: var(--space-sm) var(--space-md);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface);
        font-size: var(--text-body-sm);
        color: var(--color-on-surface-variant);
        display: flex;
        align-items: center;
        gap: var(--space-xs);
      }
      .status.warning {
        border-color: var(--color-primary);
        color: var(--color-on-surface);
      }
      .status.ok {
        border-color: var(--color-success, var(--color-primary));
        color: var(--color-on-surface);
      }
      .err-frame {
        max-height: 320px;
        overflow: auto;
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
      }
      .posts {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
      }
      .post {
        padding: var(--space-xs) var(--space-md);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface);
      }
      .post .title {
        margin: 0;
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--color-on-surface);
      }
      .post .body {
        margin: var(--space-xxs) 0 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .summary {
        margin: 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .badge {
        display: inline-block;
        margin-left: var(--space-xxs);
        padding: 0 var(--space-xxs);
        border: 1px solid var(--color-primary);
        border-radius: var(--radius-pill);
        color: var(--color-primary);
        font-size: var(--text-overline);
      }
      .spinner {
        width: 14px;
        height: 14px;
        border: 2px solid var(--color-outline);
        border-top-color: var(--color-primary);
        border-radius: 50%;
        display: inline-block;
        animation: db-spin 0.8s linear infinite;
      }
      @keyframes db-spin {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
class CacheDemo {
  /** The DI seam — the ONLY data dependency the view declares. */
  private readonly postsService = inject(PostsService);
  /** Demo-only controls over the shared store (no Dexie leak). */
  readonly admin = inject(DemoCacheAdmin);

  readonly state = signal<DemoState>({
    status: 'idle',
    posts: [],
    notice: null,
    error: null,
  });

  /** The demo's connectivity flag. Owned here so OnPush reacts to the toggle;
   *  synced into the DemoRemoteDataSource via the admin so the real service
   *  sees the same state on the next fetch. */
  readonly offline = signal(false);

  /** Drive the real data access: PostsService → POSTS_API + (POSTS_DB → Dexie). */
  async fetch(): Promise<void> {
    this.state.set({ status: 'loading', posts: [], notice: null, error: null });
    try {
      const posts = await this.postsService.getPosts();
      this.state.set({
        status: 'success',
        posts,
        notice: this.postsService.notice(),
        error: null,
      });
    } catch (e) {
      this.state.set({
        status: 'error',
        posts: [],
        notice: null,
        error: classifyError(e),
      });
    }
  }

  toggleConnectivity(): void {
    const next = !this.offline();
    this.offline.set(next);
    if (next) {
      this.admin.goOffline();
    } else {
      this.admin.goOnline();
    }
  }

  async clearCache(): Promise<void> {
    await this.admin.clearCache();
    this.state.set({
      status: 'idle',
      posts: [],
      notice: null,
      error: null,
    });
  }
}

export { CacheDemo };
