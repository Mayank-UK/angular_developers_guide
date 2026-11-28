import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SectionWrapper } from '../../../shared/components/section-wrapper/section-wrapper';
import { ContentGroupWrapper } from '../../../shared/components/content-group-wrapper/content-group-wrapper';
import { TextBlock } from '../../../shared/components/text-block/text-block';
import { CodeBlock } from '../../../shared/components/code-block/code-block';
import { Example } from '../../../shared/components/example/example';
import { CacheDemo } from './cache-demo';

/**
 * DatabaseHandlingView — local persistence the Angular way IN THIS APP.
 *
 * Documentation-by-example of the app's OWN local-persistence story (the
 * IndexedDB/Dexie cache in features/posts/data-access + the offline-first
 * fallback inside PostsService). The whole point: a component never talks to
 * IndexedDB directly. Between "the UI wants posts" and "rows in a browser
 * database" there is one deliberate seam — the PostsService → PostsDb contract
 * → Dexie — and the storage engine never leaks past it. The view depends on the
 * PostsService, not on Dexie, not on a table, not on IndexedDB. That seam is
 * what makes the store swappable (real Dexie ↔ in-memory fake) and testable
 * without a browser.
 *
 * The CENTERPIECE is a live demo that reads/writes through the REAL Dexie
 * layer, routed via the component-scoped PostsService (see cache-demo.ts +
 * demo-cache-wiring.ts).
 *
 * NOTE: the exported `DatabaseHandlingView` is declared at the BOTTOM of this
 * file. Its `imports` reference `CacheDemo`, which is a block-scoped import (not
 * a TDZ risk like a local class declaration), but the page's `SNIPPETS` const is
 * declared after the class is referenced by `snippets = SNIPPETS` — so the const
 * must be hoisted (a `const` is not hoisted). To keep that working, `snippets`
 * is assigned `SNIPPETS` (a module-level const declared below) — Angular reads
 * the field at runtime (well after module evaluation completes), so the TDZ
 * window has closed by then. This mirrors the lifecycle/api-handling siblings.
 */
@Component({
  selector: 'app-database-handling-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionWrapper,
    ContentGroupWrapper,
    TextBlock,
    CodeBlock,
    Example,
    CacheDemo,
  ],
  templateUrl: './database-handling-view.html',
  styleUrl: './database-handling-view.scss',
})
export class DatabaseHandlingView {
  /** Code listings rendered by the page's CodeBlocks (REAL source excerpts). */
  readonly snippets = SNIPPETS;
}

/* -------------------------------------------------------------------------- */
/* Code listings shown in the page's <ui-code-block> elements.                */
/* All excerpts are the REAL source in features/posts/data-access + src/core.  */
/* They are trimmed for readability but accurate to the files.                 */
/* -------------------------------------------------------------------------- */

const SNIPPETS = {
  whyLocal: `// Why a real database, not localStorage:
//
//  localStorage                 IndexedDB (via Dexie)
//  ─────────────                ──────────────────────
//  synchronous (blocks UI)      asynchronous (non-blocking)
//  ~5 MB origin cap             hundreds of MB+, often gigabytes
//  strings only                 structured objects, Blobs, files
//  no queries                   indexed by key, range/table queries
//  no transactions              transactional, multi-store
//  single tab                   shared across tabs (same origin)
//
// Posts are structured objects fetched over the network; IndexedDB is the
// right primitive. Dexie tames its awkward callback API into promises + a
// declarative schema, so this app gets the capacity without the boilerplate.`,
  contract: `// features/posts/data-access/posts-db.ts — the contract, NOT the engine.
// Just like PostsApi hides the network behind a contract, PostsDb hides the
// storage engine. PostsService holds a PostsDb, never a Dexie instance, never
// an IndexedDB request. Swappable per environment.
export abstract class PostsDb {
  abstract insertPosts(posts: PostDTO[]): Promise<void>;
  abstract getPosts(): Promise<PostDTO[]>;
  abstract clearPosts(): Promise<void>;
}

// The binding depends on the ABSTRACT, wired in posts.providers.ts:
//   { provide: PostsDb,
//     useFactory: () => useFakeDb ? inject(FakePostsDb) : inject(PostsDbService) }
// A screen injects PostsService — it never imports PostsDbService.`,
  connection: `// features/posts/data-access/posts-db.ts — PostsDbService is the ONLY place
// that imports Dexie. It owns the schema; table access lives in the small
// PostDao helper in the same file.
export class PostsDbService extends PostsDb {
  private readonly postDao?: PostDao;
  private readonly dexieAvailable: boolean;
  private memory: PostDTO[] = [];   // in-memory fallback when IndexedDB absent

  constructor() {
    super();
    const dexie = new Dexie('app_database');
    // IndexedDB is absent in some test/SSR contexts — detect at construction
    // and degrade to the in-memory store instead of throwing, so DI never
    // blows up when the engine is missing.
    this.dexieAvailable = typeof indexedDB !== 'undefined';
    if (this.dexieAvailable) {
      try {
        dexie.version(1).stores({ posts: 'id, title' }); // pk + secondary index
        const posts = dexie.table<PostDTO, number>('posts');
        this.postDao = new PostDao(posts);               // hand table to the DAO
      } catch {
        this.dexieAvailable = false;                     // schema failed → fallback
      }
    }
  }

  async insertPosts(posts: PostDTO[]): Promise<void> {
    if (this.dexieAvailable && this.postDao) return this.postDao.insertAll(posts);
    this.memory = [...posts];                            // fallback path
  }
  // getPosts() / clearPosts() branch the same way.`,
  dao: `// The PostDao helper (same file) — one table, direct data-access operations.
// Upgrades ANY engine error to a typed AppDatabaseException (cause-chained) so
// a flaky IndexedDB never leaks a raw Dexie error upward. Works with DTOs (the
// on-disk shape); the DTO→domain mapping is PostsService's job one step up.
class PostDao {
  constructor(private readonly posts: Table<PostDTO, number>) {}

  async insertAll(posts: PostDTO[]): Promise<void> {
    try {
      await this.posts.bulkPut(posts);          // upsert by primary key 'id'
    } catch (e) {
      throw new AppDatabaseException(
        \`Failed to cache posts: \${stringify(e)}\`, { cause: e });
    }
  }

  async getAll(): Promise<PostDTO[]> {
    try {
      const rows = await this.posts.toArray();
      // validate on read too — cache corruption surfaces as a typed exception
      return rows.map((r) => postDtoFromJson(r as unknown as Record<string, unknown>));
    } catch (e) {
      throw new AppDatabaseException(
        \`Failed to read posts: \${stringify(e)}\`, { cause: e });
    }
  }
  // clear() wraps this.posts.clear() the same way.`,
  seam: `// The storage engine NEVER leaks to the view. The dependency rule
// (ARCHITECTURE.md):
//
//   screen  ──inject(PostsService)──►  features/posts/data-access
//        │                                   │
//        ▼                                   ▼
//   domain Post model              POSTS_API (remote) + POSTS_DB (local)
//                                              │
//                                              ▼
//                                    PostsDbService ──► PostDao ──► Dexie
//
// The view resolves the PostsService; it never imports PostsDbService, PostDao,
// or Dexie. posts.providers.ts is the ONLY place that knows which concrete
// database implementation is wired.`,
  repository: `// features/posts/data-access/posts.service.ts — the caching policy lives in the
// service. Offline-first: on any fetch failure it falls back to the local cache.
async getPosts(): Promise<Post[]> {
  this.notice.set(null);
  let dtos: PostDTO[];
  try {
    dtos = await this.api.getPosts();                 // DTOs from the wire
  } catch (e) {
    return await this.serveFromCache(e);              // → cache fallback
  }
  try {
    await this.db.insertPosts(dtos);                  // write-through cache
  } catch (e) {
    this.logger.warning('Failed to cache posts', e);  // best-effort, non-fatal
  }
  return dtos.map(dtoToPost);                         // DTO → domain HERE
}

// serveFromCache — the offline-first matrix in one method:
private async serveFromCache(upstream: unknown): Promise<Post[]> {
  let cached: PostDTO[];
  try {
    cached = await this.db.getPosts();                // Dexie read
  } catch (cacheError) {
    // cache READ FAILED → chain a typed error over the upstream one
    throw new AppDatabaseException(
      'Cache fallback failed after a fetch error',
      { cause: upstream instanceof Error ? upstream : cacheError });
  }
  if (cached.length === 0) {
    throw upstream;        // cache MISS → the original typed error (blocking)
  }
  this.notice.set('Showing posts from the cache — the live fetch just failed.');
  return cached.map(dtoToPost);   // cache HIT → stale data + a notice (non-blocking)
}`,
  errors: `// Database errors follow the SAME thrown-error model as remote errors.
//
// 1. The DAO throws a typed AppDatabaseException (cause-chained on the raw error):
throw new AppDatabaseException('Failed to read posts', { cause: e });

// 2. During the cache fallback, PostsService chains the cache error OVER the
//    upstream network error via the standard Error.cause — the whole compound
//    story survives in one value for logs:
throw new AppDatabaseException('Cache fallback failed after a fetch error',
  { cause: upstream });
// errorCauseChain(error) →
//   "NetworkException: Simulated offline
//     → caused by: AppDatabaseException: Cache fallback failed after a fetch error"
//
// 3. The component catches, classifies (kind 'database', severity 'critical')
//    and renders — it NEVER sees a raw Dexie error or an IndexedDB event.`,
  fallback: `// features/posts/data-access/posts-db.ts — IndexedDB is absent in jsdom/SSR. The
// app detects that at construction and degrades to an in-memory store, so DI
// never blows up when the engine is missing. SAME code path either way — the
// service doesn't know which branch ran.
constructor() {
  super();
  const dexie = new Dexie('app_database');
  this.dexieAvailable = typeof indexedDB !== 'undefined';
  if (this.dexieAvailable) {
    dexie.version(1).stores({ posts: 'id, title' });
    this.postDao = new PostDao(dexie.table('posts'));
  }   // else: this.memory (a PostDTO[]) is used by every method
}

async getPosts(): Promise<PostDTO[]> {
  if (this.dexieAvailable && this.postDao) return this.postDao.getAll();
  return [...this.memory];   // tests/SSR path — no Dexie, no IndexedDB
}

// The dev wiring goes further: environment.development.ts sets wiring.db:'fake'
// so providePosts binds FakePostsDb (in-memory, reads ScenarioService) for the
// whole app. The contract/error model is REAL — only the leaf database
// implementation is swapped.`,
  providers: `// features/posts/data-access/posts.providers.ts — reads AppConfig.wiring and
// picks the real Dexie connection vs the in-memory fake. The screen injects
// PostsService — it never knows (or cares) which DB implementation is wired.
export function providePosts(config: AppConfig): EnvironmentProviders {
  const useFakeRemote = config.wiring.remote === 'fake';
  const useFakeDb = config.wiring.db === 'fake';
  return makeEnvironmentProviders([
    { provide: APP_CONFIG, useValue: config },
    { provide: Logger, useFactory: () => new Logger(config.name, !config.production) },
    { provide: PostsApi,
      useFactory: () => useFakeRemote ? inject(FakePostsApi) : inject(PostsApiService) },
    ...(useFakeRemote ? [FakePostsApi] : [PostsApiService]),
    { provide: PostsDb,
      useFactory: () => useFakeDb ? inject(FakePostsDb) : inject(PostsDbService) },
    ...(useFakeDb ? [FakePostsDb] : [PostsDbService]),
  ]);
}`,
  consume: `// THIS SCREEN's demo (features/database-handling/pages/cache-demo.ts) —
// the view injects the component-scoped PostsService and catches typed errors.
// No DAO, no Dexie, no PostsDbService import in the view.
@Component({
  providers: provideDemoPosts(),   // component-scoped: REAL PostsDbService
})                                 //   + a demo remote (toggleable offline)
class CacheDemo {
  private readonly postsService = inject(PostsService);   // the SEAM
  readonly admin = inject(DemoCacheAdmin);                // demo-only controls
  readonly state = signal<DemoState>({ status: 'idle', posts: [], notice: null, error: null });

  async fetch(): Promise<void> {
    this.state.set({ status: 'loading', posts: [], notice: null, error: null });
    try {
      const posts = await this.postsService.getPosts();
      this.state.set({ status: 'success',
        posts, notice: this.postsService.notice(), error: null }); // notice = stale cache
    } catch (e) {
      this.state.set({ status: 'error', posts: [], notice: null, error: classifyError(e) });
    }
  }
}`,
  angularVsReact: `Angular vs React sibling — same local-persistence shape, different plumbing:

• Engine — both use IndexedDB via Dexie (same PostsDb contract + DTO-on-disk,
  same typed AppDatabaseException). The React sibling (rebuilt) reaches the same
  seam through its data-access module.
• DI — Angular binds PostsDb through a provider factory keyed by AppConfig.wiring;
  a component-scoped override (this demo) re-binds it for one subtree only —
  hierarchical injectors, no container code.
• Fakes — both ship an in-memory fake for dev/tests. Angular's FakePostsDb reads
  ScenarioService signals (inject(ScenarioService)).
• Connectivity fallback — identical offline-first matrix: cache hit → posts +
  notice; cache miss → the typed error re-thrown (blocking); cache read fails →
  chained AppDatabaseException. See the API-handling screen for the live
  end-to-end drive.`,
};
