import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { SectionWrapper } from '../../../shared/components/section-wrapper/section-wrapper';
import { ContentGroupWrapper } from '../../../shared/components/content-group-wrapper/content-group-wrapper';
import { TextBlock } from '../../../shared/components/text-block/text-block';
import { CodeBlock } from '../../../shared/components/code-block/code-block';
import { Example } from '../../../shared/components/example/example';
import { ShowError } from '../../../shared/components/show-error/show-error';
import { APP_CONFIG } from '../../../core/di/tokens';
import { ScenarioService } from '../../../core/scenario/scenario.service';
import { FailureScenario } from '../../../core/scenario/failure-scenario';
import {
  classifyError,
  type ClassifiedError,
} from '../../../core/error-handling/classify';
import { PostsService } from '../../posts/data-access/posts.service';
import type { Post } from '../../posts/domain/post';

/**
 * ApiHandlingView — how data reaches the UI the ANGULAR way.
 *
 * One feature, one folder: `features/posts/data-access/` owns everything about
 * fetching posts — the `PostsService` the screens inject, the `PostsApi`
 * transport contract (fake vs live, chosen once in `providePosts`), the wire
 * DTO, and the offline-first cache policy. The view calls ONE method and
 * renders what comes back; typed errors are THROWN by the data access and
 * CAUGHT here, where the presentation decision (blocking error frame vs
 * non-blocking notice) actually belongs. There is no Result envelope and no
 * use-case class — Angular's own DI + HttpClient + interceptors are the
 * pipeline.
 *
 * This screen is documentation-by-example of the app's OWN data access. It
 * walks the real source (reading the REAL files) and then drives the real
 * `PostsService` live via the wired fakes (dev), so the error paths are
 * exercisable offline.
 *
 * NOTE: the exported `ApiHandlingView` is declared at the BOTTOM of this file.
 * Its `imports` reference a local helper component (PostsDemo) that is a
 * block-scoped declaration — the main component must come AFTER every helper it
 * names so its decorator does not read an uninitialized binding at module-
 * evaluation time (the TDZ rule the other view screens follow).
 */

/* -------------------------------------------------------------------------- */
/* Local live demo — drives the REAL PostsService. Declared BEFORE the        */
/* exported view so the view's decorator does not hit a TDZ binding.           */
/* -------------------------------------------------------------------------- */

/**
 * The four API outcomes the demo can simulate. The FakePostsApi (dev wiring)
 * reads ScenarioService signals with priority timeout > network > server, so
 * the demo writes exactly one of these at a time to steer the next fetch.
 */
const SCENARIO_OPTIONS: readonly {
  readonly value: FailureScenario;
  readonly label: string;
}[] = [
  { value: FailureScenario.None, label: 'success' },
  { value: FailureScenario.NetworkFailure, label: 'network error' },
  { value: FailureScenario.Timeout, label: 'timeout' },
  { value: FailureScenario.ServerFailure, label: 'server error (500)' },
];

type DemoStatus = 'idle' | 'loading' | 'success' | 'error';

interface DemoState {
  readonly status: DemoStatus;
  readonly posts: readonly Post[];
  /** Non-blocking notice set by PostsService when it served the cache. */
  readonly notice: string | null;
  /** Classified error from the last failed fetch (rendered blocking). */
  readonly error: ClassifiedError | null;
}

/**
 * PostsDemo — the CENTERPIECE. Calls the REAL PostsService (component-scoped
 * instance, so the notice signal is this demo's own). The view holds no
 * transport concerns; it awaits `getPosts()` in a try/catch and renders
 * loading / success / error / cache-notice with the design-system primitives.
 *
 * The scenario chips write to ScenarioService, which the wired FakePostsApi
 * (dev) reads on the next fetch — so flipping "server error" then refetching
 * drives the genuine thrown-error path end to end.
 */
@Component({
  selector: 'app-api-posts-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ShowError],
  providers: [PostsService],
  template: `
    <div class="demo">
      <div class="controls">
        <span class="wiring">
          wiring:
          <code>{{ wiringLabel() }}</code>
        </span>

        <fieldset class="scenarios">
          <legend>API scenario (written to ScenarioService)</legend>
          @for (opt of scenarioOptions; track opt.value) {
            <label class="chip" [class.is-active]="selected() === opt.value">
              <input
                type="radio"
                name="api-scenario"
                [value]="opt.value"
                [checked]="selected() === opt.value"
                (change)="selectScenario(opt.value)"
              />
              <span>{{ opt.label }}</span>
            </label>
          }
        </fieldset>

        <button type="button" class="btn primary" (click)="fetch()">
          ↻ fetch posts
        </button>
        <button type="button" class="btn" (click)="resetScenario()">
          reset scenario
        </button>
      </div>

      @switch (state().status) {
        @case ('loading') {
          <p class="status loading" data-testid="posts-loading">
            <span class="spinner" aria-hidden="true"></span>
            Loading posts through PostsService…
          </p>
        }
        @case ('error') {
          <div class="err-frame" data-testid="posts-error">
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
            <p class="status warning" data-testid="posts-warning">
              ⚠ {{ notice }} (non-blocking — served stale data).
            </p>
          }
          @if (state().posts.length === 0) {
            <p class="status empty">No posts returned.</p>
          } @else {
            <ul class="posts" data-testid="posts-list">
              @for (p of state().posts; track p.id) {
                <li class="post">
                  <p class="title">{{ p.title }}</p>
                  <p class="body">{{ p.body }}</p>
                </li>
              }
            </ul>
          }
          <p class="summary">
            {{ state().posts.length }} post(s) from PostsService ·
            errors <strong>thrown</strong> by data access, caught here
          </p>
        }
        @default {
          <p class="status idle">
            Press <em>fetch posts</em> — the view calls
            <code>inject(PostsService).getPosts()</code> and renders the
            resolved posts (or catches the typed error).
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
        gap: var(--space-sm);
      }
      .controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-xs);
      }
      .wiring {
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .wiring code {
        font-family: var(--font-mono);
        color: var(--color-on-surface);
      }
      .scenarios {
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        padding: var(--space-xxs) var(--space-xs);
        display: inline-flex;
        flex-wrap: wrap;
        gap: var(--space-xxs);
      }
      .scenarios legend {
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
        padding: 0 var(--space-xxs);
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xxs);
        padding: var(--space-xxs) var(--space-xs);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-pill);
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
        cursor: pointer;
      }
      .chip input {
        accent-color: var(--color-primary);
      }
      .chip.is-active {
        border-color: var(--color-primary);
        color: var(--color-on-surface);
        background: var(--color-surface-variant);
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
      .btn.primary {
        border-color: var(--color-primary);
        color: var(--color-primary);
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
      .status.idle code {
        font-family: var(--font-mono);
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
      .summary strong {
        color: var(--color-on-surface);
      }
      .spinner {
        width: 14px;
        height: 14px;
        border: 2px solid var(--color-outline);
        border-top-color: var(--color-primary);
        border-radius: 50%;
        display: inline-block;
        animation: api-spin 0.8s linear infinite;
      }
      @keyframes api-spin {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
class PostsDemo {
  /** The ONE data dependency: the posts feature's data-access service. */
  private readonly postsService = inject(PostsService);
  private readonly scenario = inject(ScenarioService);
  private readonly config = inject(APP_CONFIG);

  readonly state = signal<DemoState>({
    status: 'idle',
    posts: [],
    notice: null,
    error: null,
  });
  readonly scenarioOptions = SCENARIO_OPTIONS;

  /** Reflects the live ScenarioService priority (timeout > network > server). */
  readonly selected = computed<FailureScenario>(() => this.scenario.apiScenario());

  readonly wiringLabel = computed(
    () => `${this.config.wiring.remote} remote · ${this.config.wiring.db} db`,
  );

  /** Drive the real data access: PostsService → POSTS_API / POSTS_DB. */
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

  /** Write exactly one scenario into the ScenarioService signals. */
  selectScenario(s: FailureScenario): void {
    this.scenario.injectNetworkFailure.set(s === FailureScenario.NetworkFailure);
    this.scenario.injectTimeout.set(s === FailureScenario.Timeout);
    this.scenario.injectServerFailure.set(s === FailureScenario.ServerFailure);
  }

  resetScenario(): void {
    this.scenario.reset();
  }
}

/* -------------------------------------------------------------------------- */
/* The exported view — declared AFTER PostsDemo (TDZ rule).                    */
/* -------------------------------------------------------------------------- */

@Component({
  selector: 'app-api-handling-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionWrapper,
    ContentGroupWrapper,
    TextBlock,
    CodeBlock,
    Example,
    PostsDemo,
  ],
  templateUrl: './api-handling-view.html',
  styleUrl: './api-handling-view.scss',
})
export class ApiHandlingView {
  /** Code listings rendered by the page's CodeBlocks (REAL source excerpts). */
  readonly snippets = SNIPPETS;
}

/* -------------------------------------------------------------------------- */
/* Code listings shown in the page's <ui-code-block> elements.                */
/* All excerpts are the REAL source in src/app/features/posts + src/core.      */
/* -------------------------------------------------------------------------- */

const SNIPPETS = {
  pipeline: `UI  (component, OnPush + signals)
        │  await inject(PostsService).getPosts()      ← the ONE seam
        ▼
PostsService                     ← features/posts/data-access: caching policy
   ├──► POSTS_API  ('fake' → FakePostsApi · 'live' → PostsApiService)
   │        └── HttpClient → functional interceptors (retry) → REST /posts
   │            returns PostDTO[]      engine error → TYPED exception (thrown)
   └──► POSTS_DB    ('fake' → FakePostsDb · 'live' → PostsDbService / Dexie)
            write-through cache · on fetch failure: serve cache + notice signal

   typed errors travel by THROWING; the component catches and decides
   the presentation (blocking error frame vs non-blocking notice)`,
  feature: `src/app/features/posts/          ← ONE folder owns the posts data
├── domain/
│   └── post.ts                    # Post — the model the UI consumes
└── data-access/
    ├── posts.service.ts           # PostsService — the service screens inject
    ├── posts-api.ts               # PostsApi contract + PostsApiService (HttpClient)
    ├── fake-posts-api.ts          # dev stand-in, reads ScenarioService
    ├── posts-db.ts                # PostsDb contract + PostsDbService (Dexie)
    ├── fake-posts-db.ts           # in-memory cache fake
    ├── post.dto.ts                # wire shape + validation + DTO→Post mapping
    └── posts.providers.ts         # providePosts(config) — fake-vs-live wiring

Screens import ONLY PostsService (and the Post model). The DTO, the Dexie
tables, and the concrete API/DB classes stay inside the folder —Angular's
public-API discipline without an Nx lib.`,
  service: `// features/posts/data-access/posts.service.ts — providedIn: 'root'.
@Injectable({ providedIn: 'root' })
export class PostsService {
  private readonly api = inject(POSTS_API);
  private readonly db = inject(POSTS_DB);
  private readonly logger = inject(Logger);

  /** Non-blocking notice for the most recent call (e.g. served stale cache). */
  readonly notice = signal<string | null>(null);

  async getPosts(): Promise<Post[]> {
    this.notice.set(null);
    let dtos: PostDTO[];
    try {
      dtos = await this.api.getPosts();
    } catch (e) {
      return await this.serveFromCache(e);   // may re-throw
    }
    try { await this.db.insertPosts(dtos); } // write-through (best-effort)
    catch (e) { this.logger.warning('Failed to cache posts', e); }
    return dtos.map(dtoToPost);
  }

  // serveFromCache: cache hit  → cached posts + notice.set('Showing posts…')
  //                 cache miss → re-throw the original typed error (blocking)
  //                 cache read fails → new AppDatabaseException({ cause: upstream })
}`,
  tokens: `// Contracts as ABSTRACT CLASSES — the idiomatic Angular DI shape. No interface +
// InjectionToken pair, no separate token file: the class IS the token.
// features/posts/data-access/posts-api.ts
export abstract class PostsApi {
  abstract getPosts(): Promise<PostDTO[]>;
}
export class PostsApiService extends PostsApi { /* HttpClient */ }

// features/posts/data-access/posts.providers.ts — the fake-vs-live choice,
// made ONCE from AppConfig.wiring at bootstrap:
{ provide: PostsApi,
  useFactory: () =>
    config.wiring.remote === 'fake' ? inject(FakePostsApi) : inject(PostsApiService) }

// APP_CONFIG stays a classic InjectionToken (a value, not a service):
export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');`,
  dto: `// features/posts/data-access/post.dto.ts — the wire/transport shape. Responsible
// for (de)serialization and mapping to the domain Post. DTOs NEVER leave the
// data-access folder.
export interface PostDTO {
  id: number;
  title: string;
  body: string;
}

// Deserialize + VALIDATE (don't coerce): a malformed payload throws, so bad
// server data surfaces as a typed error instead of NaN ids reaching the UI.
export function postDtoFromJson(json: Record<string, unknown>): PostDTO {
  const { id, title, body } = json;
  if (typeof id !== 'number' || !Number.isInteger(id)) {
    throw new Error('Invalid post: id must be an integer');
  }
  if (typeof title !== 'string') throw new Error('Invalid post: title must be a string');
  if (typeof body !== 'string')  throw new Error('Invalid post: body must be a string');
  return { id, title, body };
}

// DTO → domain model (the mapping happens ONCE, in the data-access folder).
export function dtoToPost(dto: PostDTO): Post {
  return { id: dto.id, title: dto.title, body: dto.body };
}`,
  remote: `// features/posts/data-access/posts-api.ts — the live transport wrapping
// HttpClient. DTOs never cross into the UI. Raw engine errors are upgraded to
// typed exceptions before they leave the folder.
export class PostsApiService extends PostsApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(APP_CONFIG);

  override async getPosts(): Promise<PostDTO[]> {
    try {
      const data = await firstValueFrom(
        this.http.get<unknown>(\`\${this.config.apiBaseUrl}/posts\`),
      );
      if (!Array.isArray(data)) throw new ServerException('Expected a list of posts');
      return (data as Record<string, unknown>[]).map(postDtoFromJson);
    } catch (e) {
      throw toAppException(e);   // HttpErrorResponse / TypeError / … → typed
    }
  }
}`,
  interceptor: `// src/core/interceptors/retry.interceptor.ts — functional HttpInterceptorFn.
// Idempotent-only, exponential full-jitter, never retries errors that are
// already typed AppExceptions (they are intentional, not transient).
export const retryInterceptor: HttpInterceptorFn = (req, next) => {
  let attempt = 0;
  const attemptRequest = (currentReq) =>
    next(currentReq).pipe(
      catchError((error: unknown) => {
        if (error instanceof AppException) return throwError(() => error);
        if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
        const exception = httpErrorToException(error);   // status → typed error
        const retryable =
          IDEMPOTENT_METHODS.has(currentReq.method.toLowerCase()) &&
          isTransient(exception);                         // network/timeout only
        if (retryable && attempt < MAX_RETRIES) {
          attempt += 1;
          return timer(jitteredDelay(attempt))            // random(0, base * 2^(n-1))
            .pipe(concatMap(() => attemptRequest(currentReq)));
        }
        return throwError(() => exception);               // typed → caller
      }),
    );
  return attemptRequest(req);
};`,
  httpMap: `// src/core/error-handling/http-error.ts — single source of truth for the
// HttpErrorResponse → typed-exception mapping (used by toAppException AND the
// retry interceptor, so callers only ever catch typed errors).
export function httpErrorToException(e: HttpErrorResponse): AppException {
  const status = e.status;
  if (status === 0)            return new NetworkException(e.message, { cause: e });
  if (status === 408)          return new TimeoutException('Request timed out', { cause: e });
  if (status === 401 || status === 403)
                               return new AuthException(\`Authentication failed (\${status})\`, { cause: e });
  if (status >= 500 && status <= 599)
                               return new ServerException(serverMessage(e) ?? \`Server returned \${status}\`, { cause: e });
  return new ServerException(serverMessage(e) ?? \`Server returned \${status}\`, { cause: e });
}

// One stage, not two: the typed exception IS the error the component catches.
// The standard Error.cause chain preserves the whole story for logs — no
// separate Failure type, no Result envelope.`,
  providers: `// features/posts/data-access/posts.providers.ts — the composition root for the
// feature. Reads AppConfig.wiring (fake | live) and binds the contracts.
// HttpClient is NOT provided here — the live path consumes
// provideHttpClient(withInterceptors([retryInterceptor])) from app.config.ts.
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
  fake: `// features/posts/data-access/fake-posts-api.ts — dev-only stand-in for the
// live transport. Returns canned PostDTO[] after a delay; throws typed
// exceptions based on ScenarioService toggles, so the error paths are
// exercisable offline.
export class FakePostsApi extends PostsApi {
  private readonly scenario = inject(ScenarioService);

  override async getPosts(): Promise<PostDTO[]> {
    await delay(600);
    if (this.scenario.shouldInjectTimeout())       throw new TimeoutException('…');
    if (this.scenario.shouldInjectNetworkFailure()) throw new NetworkException('…');
    if (this.scenario.shouldInjectServerFailure())  throw new ServerException('…');
    return [...this.posts];
  }
}`,
  consume: `// THIS SCREEN's demo (src/app/features/api-handling/pages/) —
// the view injects PostsService and catches typed errors. No HttpClient, no
// DTO, no concrete API/DB class import in the view.
type DemoStatus = 'idle' | 'loading' | 'success' | 'error';

private readonly postsService = inject(PostsService);   // the ONE seam
readonly state = signal<DemoState>({ status: 'idle', posts: [], notice: null, error: null });

async fetch(): Promise<void> {
  this.state.set({ status: 'loading', posts: [], notice: null, error: null });
  try {
    const posts = await this.postsService.getPosts();
    this.state.set({ status: 'success', posts, notice: this.postsService.notice(), error: null });
  } catch (e) {
    this.state.set({ status: 'error', posts: [], notice: null, error: classifyError(e) });
  }
}

// template: @switch (state().status) { … loading / <ui-show-error/> / post list … }`,
  contrast: `CONTRAST EXHIBIT — what this guide used to ship (and why Angular doesn't need it):

Earlier versions of this guide (and its React sibling) ported a mobile-style
template onto the web: one GET spread across a use-case class, a repository
interface + impl, a DAO, a Result<T> envelope, and a two-stage exception→Failure
pipeline. That shape is idiomatic in Flutter/Android (official platform
guidance) — it is NOT the Angular standard, and Angular's own tooling already
solves each of its concerns:

• Use case class        → not needed: a service IS the app's application layer.
                          Angular DI provides testability via class providers.
• Repository interface  → abstract class + provider binding (PostsApi above), or
  + impl + DI token       simply the service itself for the common case.
• Result<T> envelope    → exceptions + try/catch: Angular, RxJS and JS all have
                          first-class error propagation; Error.cause chains the
                          story. A union forces .ok-narrowing at every call site.
• AppException→Failure  → one typed exception stage; the COMPONENT decides the
  two-stage mapping       presentation (classifyError + <ui-show-error/>).
• Layer-first folders   → folders by feature (core/ + shared/ + features/) —
                          see the Architecture screen.

The pipeline above remains in the git history as the contrast; the code you are
reading is the Angular-standard shape.`,
  angularVsReact: `Angular vs React sibling — same feature-first goals, different plumbing:

• DI — Angular has FIRST-CLASS DI (providers + inject() + hierarchical
  injectors). There is no external container to add: the PostsService binding
  lives in providePosts(), the demo overrides it at component level.
• HTTP client — Angular HttpClient (Observables) + functional interceptors vs
  axios + interceptors. Same concept; the retry.interceptor here is an
  HttpInterceptorFn (idempotent + jittered).
• Transport shape — TypeScript types are erased at runtime, so a DTO is a plain
  interface + pure conversion fns (postDtoFromJson / dtoToPost).
• Errors — typed exceptions THROWN by data access, CAUGHT per component.
  classifyError maps a caught error to {kind, severity, message} for rendering.
  The React sibling (rebuilt) uses TanStack Query for server state; Angular's
  ecosystem equivalent is HttpClient + signals / httpResource — see the RxJS /
  server-state screen.
• State machine — this view uses a small signal state (DemoStatus) driven by
  the awaited promise. The NgRx/RxJS siblings cover the heavier cases.`,
};
