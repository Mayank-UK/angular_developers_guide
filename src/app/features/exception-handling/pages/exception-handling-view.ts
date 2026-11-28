import { HttpErrorResponse } from '@angular/common/http';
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
import { ScenarioService } from '../../../core/scenario/scenario.service';
import { FailureScenario } from '../../../core/scenario/failure-scenario';
import {
  httpErrorToException,
  toAppException,
} from '../../../core/error-handling/http-error';
import {
  classifyError,
  errorCauseChain,
  type ClassifiedError,
} from '../../../core/error-handling/classify';
import {
  AppDatabaseException,
  AuthException,
  NetworkException,
  ServerException,
  TimeoutException,
} from '../../../core/error-handling/exceptions';
import { PostsService } from '../../posts/data-access/posts.service';

/**
 * ExceptionHandlingView — how errors travel in THIS app, the ANGULAR way.
 *
 * The app's error model is one stage plus one presentation decision:
 *
 *   engine error (HttpClient / IndexedDB / JSON)
 *       │  toAppException / httpErrorToException  (core/error-handling)
 *       ▼
 *   typed AppException  — THROWN by the data access, chained via Error.cause
 *       │  the component CATCHES it
 *       ▼
 *   classifyError(e)    — { kind, severity, message } for rendering
 *       ▼
 *   presentation        — critical → blocking <ui-show-error/>; warning → banner
 *
 * There is no Result envelope and no second "Failure" type: exceptions are the
 * platform's error channel, `Error.cause` is the chain, and the component owns
 * the presentation decision. This screen reads the REAL source
 * (src/core/error-handling + features/posts/data-access) and drives the REAL
 * pipeline three ways live: (1) the posts data access produces real thrown
 * errors for each failure scenario, (2) the real httpErrorToException +
 * classifyError functions map a chosen HTTP status right in the browser, and
 * (3) the severity-driven presentation renders through <ui-show-error/>.
 *
 * NOTE: the exported `ExceptionHandlingView` is declared at the BOTTOM of this
 * file. Its `imports` reference local helper components (PipelineDemo,
 * MappingDemo, SeverityDemo) that are block-scoped declarations — the main
 * component must come AFTER every helper it names so its decorator does not
 * read an uninitialized binding at module-evaluation time (the TDZ rule every
 * view screen follows).
 */

/* -------------------------------------------------------------------------- */
/* Local live demos — declared BEFORE the exported view (TDZ rule).            */
/* Each uses REAL types from src/core/error-handling.                          */
/* -------------------------------------------------------------------------- */

/**
 * The status codes the mapping demo can synthesise. Covers every branch of
 * httpErrorToException: 0 (network), 408 (timeout), 401/403 (auth), 5xx
 * (server), and "any other status" (404 not-found → server, because the server
 * answered). Each entry carries the canned HttpErrorResponse fields the real
 * mapper reads.
 */
interface StatusOption {
  readonly value: number;
  readonly label: string;
  readonly statusText: string;
  readonly body: unknown;
  readonly note: string;
}

const STATUS_OPTIONS: readonly StatusOption[] = [
  {
    value: 0,
    label: '0 · network (no response)',
    statusText: 'Unknown',
    body: null,
    note: 'Connectivity / DNS / cert — status 0 → NetworkException.',
  },
  {
    value: 408,
    label: '408 · timeout',
    statusText: 'Request Timeout',
    body: null,
    note: '408 → TimeoutException (which extends NetworkException).',
  },
  {
    value: 401,
    label: '401 · unauthorized',
    statusText: 'Unauthorized',
    body: { message: 'Token expired' },
    note: '401/403 → AuthException → severity warning (non-blocking banner).',
  },
  {
    value: 404,
    label: '404 · not found',
    statusText: 'Not Found',
    body: { message: 'Post not found' },
    note: 'The server answered → ServerException (the response default).',
  },
  {
    value: 500,
    label: '500 · server error',
    statusText: 'Internal Server Error',
    body: { message: 'Database is down' },
    note: '5xx → ServerException, carrying the body message if present.',
  },
  {
    value: 503,
    label: '503 · service unavailable',
    statusText: 'Service Unavailable',
    body: null,
    note: '5xx → ServerException; retry interceptor would have retried this.',
  },
];

/**
 * PipelineDemo — drives the REAL data access. inject(PostsService) + await
 * getPosts() in a try/catch: success renders the posts, a caught typed error
 * renders through classifyError → <ui-show-error/>. Scenario chips write to
 * ScenarioService, which the wired FakePostsApi (dev) reads on the next fetch —
 * so flipping to "server error" then rerunning drives the genuine thrown-error
 * path end to end. This is the same seam the API-handling screen exercises;
 * here it is the live evidence that data access THROWS and the component
 * CATCHES, producing a blocking error frame for every failure scenario.
 */
const SCENARIO_OPTIONS: readonly {
  readonly value: FailureScenario;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    value: FailureScenario.None,
    label: 'success',
    hint: 'No failure — getPosts() resolves with posts.',
  },
  {
    value: FailureScenario.NetworkFailure,
    label: 'network error',
    hint: 'NetworkException thrown → caught → critical error frame.',
  },
  {
    value: FailureScenario.Timeout,
    label: 'timeout',
    hint: 'TimeoutException thrown → caught → critical error frame.',
  },
  {
    value: FailureScenario.ServerFailure,
    label: 'server error (500)',
    hint: 'ServerException thrown → caught → critical error frame.',
  },
];

type DemoStatus = 'idle' | 'loading' | 'success' | 'error';

interface DemoState {
  readonly status: DemoStatus;
  readonly posts: readonly { readonly id: number; readonly title: string; readonly body: string }[];
  /** Non-blocking notice set by PostsService when it served the cache. */
  readonly notice: string | null;
  /** Classified error from the last failed fetch (rendered blocking). */
  readonly error: ClassifiedError | null;
}

@Component({
  selector: 'app-exception-pipeline-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ShowError],
  providers: [PostsService],
  template: `
    <div class="demo">
      <div class="controls">
        <fieldset class="scenarios">
          <legend>API scenario (written to ScenarioService)</legend>
          @for (opt of scenarioOptions; track opt.value) {
            <label class="chip" [class.is-active]="selected() === opt.value">
              <input
                type="radio"
                name="exc-scenario"
                [value]="opt.value"
                [checked]="selected() === opt.value"
                (change)="selectScenario(opt.value)"
              />
              <span>{{ opt.label }}</span>
            </label>
          }
        </fieldset>

        <button type="button" class="btn primary" (click)="run()">
          ↻ run pipeline
        </button>
        <button type="button" class="btn" (click)="resetScenario()">
          reset
        </button>
      </div>

      <p class="hint">
        {{ activeHint() }}
      </p>

      @switch (state().status) {
        @case ('loading') {
          <p class="status loading">
            <span class="spinner" aria-hidden="true"></span>
            Running through the data access…
          </p>
        }
        @case ('error') {
          <div class="err-frame">
            <ui-show-error
              [message]="state().error?.message ?? 'Unknown error'"
              [severity]="state().error?.severity ?? 'critical'"
              [kind]="state().error?.kind ?? 'unknown'"
              (retry)="run()"
            />
          </div>
          <p class="detail">
            caught <code>{{ errorClassName() }}</code> · classifyError → severity
            <strong>{{ state().error?.severity }}</strong> · rendered blocking
            because the component chose the critical treatment.
          </p>
        }
        @case ('success') {
          @if (state().notice; as notice) {
            <p class="status warning">
              ⚠ {{ notice }} (non-blocking — served stale data).
            </p>
          }
          @if (state().posts.length === 0) {
            <p class="status empty">No posts returned.</p>
          } @else {
            <ul class="posts">
              @for (p of state().posts; track p.id) {
                <li class="post">
                  <p class="title">{{ p.title }}</p>
                  <p class="body">{{ p.body }}</p>
                </li>
              }
            </ul>
          }
          <p class="detail">
            getPosts() resolved · {{ state().posts.length }} post(s).
          </p>
        }
        @default {
          <p class="status idle">
            Press <em>run pipeline</em> — the view calls
            <code>inject(PostsService).getPosts()</code> inside a try/catch and
            renders the posts — or the caught typed error.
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
      .hint {
        margin: 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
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
        border-color: var(--color-warning);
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
      .detail {
        margin: 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .detail strong {
        color: var(--color-on-surface);
      }
      .detail code {
        font-family: var(--font-mono);
      }
      .spinner {
        width: 14px;
        height: 14px;
        border: 2px solid var(--color-outline);
        border-top-color: var(--color-primary);
        border-radius: 50%;
        display: inline-block;
        animation: exc-spin 0.8s linear infinite;
      }
      @keyframes exc-spin {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
class PipelineDemo {
  /** The posts feature's data-access service (component-scoped instance). */
  private readonly postsService = inject(PostsService);
  private readonly scenario = inject(ScenarioService);

  readonly state = signal<DemoState>({
    status: 'idle',
    posts: [],
    notice: null,
    error: null,
  });
  readonly scenarioOptions = SCENARIO_OPTIONS;

  /** Reflects the live ScenarioService priority (timeout > network > server). */
  readonly selected = computed<FailureScenario>(() => this.scenario.apiScenario());

  readonly activeHint = computed(() => {
    const match = SCENARIO_OPTIONS.find((o) => o.value === this.selected());
    return match ? match.hint : '';
  });

  readonly errorClassName = computed(
    () => this.state().error?.kind ?? '—',
  );

  /** Drive the real data access: PostsService → POSTS_API / POSTS_DB. */
  async run(): Promise<void> {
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
    this.state.set({ status: 'idle', posts: [], notice: null, error: null });
  }
}

/**
 * MappingDemo — synthesises a real HttpErrorResponse for a chosen status code
 * and runs it through the REAL httpErrorToException + classifyError (the exact
 * functions in src/core/error-handling). The result is a typed exception
 * chained onto the original, plus the presentation fields a component would
 * derive from it. This is the single source of truth for the "404 maps to
 * what?" question.
 */
@Component({
  selector: 'app-exception-mapping-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="demo">
      <div class="controls">
        <label class="pick">
          HTTP response status
          <select
            [value]="selected().value"
            (change)="onSelect($event)"
            aria-label="HTTP response status"
          >
            @for (opt of statusOptions; track opt.value) {
              <option [value]="opt.value">{{ opt.label }}</option>
            }
          </select>
        </label>
      </div>

      <div class="pipeline">
        <div class="step">
          <p class="step-label">HttpErrorResponse</p>
          <pre class="code">{{ httpErrorText() }}</pre>
        </div>
        <p class="arrow" aria-hidden="true">▼ httpErrorToException (throws)</p>
        <div class="step">
          <p class="step-label">Typed AppException (chained via Error.cause)</p>
          <pre class="code">{{ exceptionText() }}</pre>
        </div>
        <p class="arrow" aria-hidden="true">▼ classifyError (the component's presentation decision)</p>
        <div class="step result">
          <p class="step-label">ClassifiedError — what the UI renders</p>
          <pre class="code">{{ classifiedText() }}</pre>
        </div>
      </div>

      <p class="note">{{ selected().note }}</p>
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
        gap: var(--space-xs);
      }
      .pick {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xs);
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .pick select {
        padding: var(--space-xxs) var(--space-xs);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface);
        color: var(--color-on-surface);
        font-size: var(--text-body-sm);
      }
      .pipeline {
        display: flex;
        flex-direction: column;
        gap: var(--space-xxs);
      }
      .step {
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface);
        padding: var(--space-xs) var(--space-md);
      }
      .step.result {
        border-color: var(--color-primary);
        background: var(--color-surface-variant);
      }
      .step-label {
        margin: 0 0 var(--space-xxs);
        font-size: var(--text-overline);
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--color-on-surface-variant);
      }
      .arrow {
        margin: 0;
        text-align: center;
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        color: var(--color-primary);
      }
      .code {
        margin: 0;
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        line-height: 1.5;
        color: var(--color-on-surface);
        white-space: pre-wrap;
        word-break: break-word;
      }
      .note {
        margin: 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
    `,
  ],
})
class MappingDemo {
  readonly statusOptions = STATUS_OPTIONS;
  readonly selected = signal<StatusOption>(STATUS_OPTIONS[0]);

  /** Build a real HttpErrorResponse from the selected option. */
  private readonly httpError = computed<HttpErrorResponse>(() => {
    const opt = this.selected();
    return new HttpErrorResponse({
      status: opt.value,
      statusText: opt.statusText,
      url: '/api/posts',
      error: opt.body,
    });
  });

  /** Run the REAL mapper: HttpErrorResponse → typed AppException. */
  private readonly exception = computed(() =>
    httpErrorToException(this.httpError()),
  );

  /** Run the REAL classifier: AppException → presentation fields. */
  private readonly classified = computed<ClassifiedError>(() =>
    classifyError(this.exception()),
  );

  readonly httpErrorText = computed(() => {
    const e = this.httpError();
    return `HttpErrorResponse {
  status: ${e.status},
  statusText: '${e.statusText}',
  url: '${e.url ?? '/api/posts'}',
  error: ${JSON.stringify(e.error)},
  name: '${e.name}'
}`;
  });

  readonly exceptionText = computed(() => {
    const ex = this.exception();
    return `${ex.constructor.name} {
  message: '${ex.message}',
  cause: ${describeCause(ex.cause)}
}`;
  });

  readonly classifiedText = computed(() => {
    const c = this.classified();
    return `classifyError(exception) → {
  kind: '${c.kind}',
  severity: '${c.severity}',
  message: '${c.message}'
}
// severity drives the treatment: critical → <ui-show-error/>; warning → banner`;
  });

  onSelect(event: Event): void {
    const value = Number((event.target as HTMLSelectElement).value);
    const match = STATUS_OPTIONS.find((o) => o.value === value);
    if (match) this.selected.set(match);
  }
}

/** SeverityDemo — pick a demo error, see the REAL severity-driven UI choice.
 *  Uses the REAL typed exception classes + classifyError. The template branches
 *  on the classified severity exactly the way a consuming view does: critical →
 *  blocking <ui-show-error/>; warning → non-blocking banner. Includes a chained
 *  cache error (AppDatabaseException with the network error as its Error.cause)
 *  so the fallback path is visible. */
interface KindOption {
  readonly value: string;
  readonly label: string;
  readonly build: () => unknown;
}

const KIND_OPTIONS: readonly KindOption[] = [
  {
    value: 'network',
    label: 'NetworkException (critical)',
    build: () => new NetworkException('No internet connection'),
  },
  {
    value: 'server',
    label: 'ServerException (critical)',
    build: () => new ServerException('Server returned 500'),
  },
  {
    value: 'auth',
    label: 'AuthException (warning)',
    build: () => new AuthException('Authentication failed (401)'),
  },
  {
    value: 'cache-warn',
    label: 'NetworkException + notice (stale cache served)',
    build: () =>
      new NetworkException('No internet connection — stale cache served'),
  },
  {
    value: 'cache-critical',
    label: 'Chained cache failure (cache was last resort)',
    build: () =>
      new AppDatabaseException('Cache fallback failed', {
        cause: new NetworkException('No internet connection'),
      }),
  },
  {
    value: 'database',
    label: 'AppDatabaseException (critical)',
    build: () => new AppDatabaseException('IndexedDB read failed'),
  },
  {
    value: 'unknown',
    label: 'Untyped error (critical)',
    build: () => new Error('Something went wrong'),
  },
];

@Component({
  selector: 'app-exception-severity-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ShowError],
  template: `
    <div class="demo">
      <div class="controls">
        <label class="pick">
          Caught error
          <select
            [value]="selected().value"
            (change)="onSelect($event)"
            aria-label="Caught error"
          >
            @for (opt of kindOptions; track opt.value) {
              <option [value]="opt.value">{{ opt.label }}</option>
            }
          </select>
        </label>
        <span class="badge" [attr.data-severity]="classified().severity">
          {{ classified().kind }} · {{ classified().severity }}
        </span>
      </div>

      @switch (classified().severity) {
        @case ('critical') {
          <div class="err-frame">
            <ui-show-error
              [message]="classified().message"
              [severity]="classified().severity"
              [kind]="classified().kind"
              (retry)="rebuild()"
            />
          </div>
          <p class="treatment">
            severity is <strong>critical</strong> → blocking
            <code>&lt;ui-show-error/&gt;</code> (full-screen).
          </p>
        }
        @default {
          <div class="banner" [attr.data-severity]="classified().severity" role="status">
            <span class="glyph" aria-hidden="true">⚠</span>
            <span class="banner-msg">{{ classified().message }}</span>
            <button
              type="button"
              class="dismiss"
              (click)="dismiss()"
              aria-label="Dismiss warning"
            >
              ✕
            </button>
          </div>
          <p class="treatment">
            severity is <strong>{{ classified().severity }}</strong> → non-blocking
            banner (the screen keeps rendering; a toast would auto-dismiss).
          </p>
        }
      }

      @if (!dismissed()) {
        <pre class="chain">{{ chainText() }}</pre>
      } @else {
        <p class="treatment">
          <em>(warning dismissed — re-select to bring it back)</em>
        </p>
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
      .pick {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xs);
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .pick select {
        padding: var(--space-xxs) var(--space-xs);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface);
        color: var(--color-on-surface);
        font-size: var(--text-body-sm);
      }
      .badge {
        padding: var(--space-xxs) var(--space-xs);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-pill);
        font-size: var(--text-overline);
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }
      .badge[data-severity='critical'] {
        border-color: var(--color-critical);
        color: var(--color-critical);
      }
      .badge[data-severity='warning'] {
        border-color: var(--color-warning);
        color: var(--color-warning);
      }
      .badge[data-severity='info'] {
        border-color: var(--color-info);
        color: var(--color-info);
      }
      .err-frame {
        max-height: 320px;
        overflow: auto;
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
      }
      .banner {
        display: flex;
        align-items: center;
        gap: var(--space-xs);
        padding: var(--space-xs) var(--space-md);
        border: 1px solid var(--color-warning);
        border-radius: var(--radius-md);
        background: var(--color-surface);
        color: var(--color-on-surface);
        font-size: var(--text-body-sm);
      }
      .banner[data-severity='info'] {
        border-color: var(--color-info);
      }
      .banner .glyph {
        font-size: 1rem;
      }
      .banner-msg {
        flex: 1;
      }
      .dismiss {
        border: none;
        background: transparent;
        color: var(--color-on-surface-variant);
        cursor: pointer;
        font-size: var(--text-body-sm);
      }
      .treatment {
        margin: 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .treatment strong {
        color: var(--color-on-surface);
      }
      .treatment code {
        font-family: var(--font-mono);
      }
      .chain {
        margin: 0;
        padding: var(--space-xs) var(--space-md);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface-variant);
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        line-height: 1.5;
        color: var(--color-on-surface);
        white-space: pre-wrap;
        word-break: break-word;
      }
    `,
  ],
})
class SeverityDemo {
  readonly kindOptions = KIND_OPTIONS;
  readonly selected = signal<KindOption>(KIND_OPTIONS[0]);
  readonly dismissed = signal<boolean>(false);

  /** A fresh demo error built from the REAL exception constructors. */
  private readonly error = computed(() => this.selected().build());

  /** The REAL classifier turns it into presentation fields. */
  readonly classified = computed<ClassifiedError>(() =>
    classifyError(this.error()),
  );

  /** The REAL Error.cause chain — the story that goes to the logs. */
  readonly chainText = computed(() => errorCauseChain(this.error()));

  onSelect(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const match = KIND_OPTIONS.find((o) => o.value === value);
    if (match) {
      this.selected.set(match);
      this.dismissed.set(false);
    }
  }

  /** "Retry" on the blocking path rebuilds the same error (demo only). */
  rebuild(): void {
    this.selected.set({ ...this.selected() });
  }

  dismiss(): void {
    this.dismissed.set(true);
  }
}

/* -------------------------------------------------------------------------- */
/* The exported view — declared AFTER the demo components (TDZ rule).          */
/* -------------------------------------------------------------------------- */

@Component({
  selector: 'app-exception-handling-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionWrapper,
    ContentGroupWrapper,
    TextBlock,
    CodeBlock,
    Example,
    PipelineDemo,
    MappingDemo,
    SeverityDemo,
  ],
  templateUrl: './exception-handling-view.html',
  styleUrl: './exception-handling-view.scss',
})
export class ExceptionHandlingView {
  /** Code listings rendered by the page's CodeBlocks (REAL source excerpts). */
  readonly snippets = SNIPPETS;
}

/* -------------------------------------------------------------------------- */
/* Code listings shown in the page's <ui-code-block> elements.                */
/* All excerpts are the REAL source in src/core/error-handling + features.     */
/* -------------------------------------------------------------------------- */

const SNIPPETS = {
  pipeline: `engine error (HttpClient / IndexedDB / JSON)
   │  PostsApiService / PostsDb catch (toAppException)
   ▼
typed AppException   (NetworkException, ServerException, AuthException,
   │                  TimeoutException, AppDatabaseException — chained via .cause)
   │  THROWN by the data access — the platform's error channel, not a value
   ▼
component catch      (try { … } catch (e) { … } — the presentation decision)
   │  classifyError(e) → { kind, severity, message }
   ▼
critical → full-screen <ui-show-error/>      (blocking — no usable data)
warning  → non-blocking banner / toast        (data still usable, e.g. stale cache)
info     → non-blocking banner / toast        (dismissible; data still usable)

There is NO Result envelope and NO second Failure type: one error stage +
one presentation decision, connected by the standard Error.cause chain.`,
  exceptions: `// src/core/error-handling/exceptions.ts — the typed error vocabulary.
// Abstract Error subclass; concrete ones name the kinds of failure the data
// access can hit. Each carries an optional .cause (the original error) so the
// full chain of "what really happened" is preserved for logs — the STANDARD
// Error.cause, not a custom type.

export type AppExceptionCause = unknown;
export interface AppExceptionOptions { cause?: AppExceptionCause }

export abstract class AppException extends Error {
  override readonly cause?: AppExceptionCause;
  constructor(message: string, options: AppExceptionOptions = {}) {
    super(message);
    this.name = this.constructor.name;
    this.cause = options.cause;   // assigned after super() so it survives
  }
}

export class NetworkException     extends AppException {}   // status 0 / fetch failed
export class ServerException      extends AppException {}   // non-2xx response
export class TimeoutException     extends NetworkException {} // status 408
export class AuthException        extends AppException {}   // 401 / 403
export class AppDatabaseException extends AppException {}   // IndexedDB / Dexie`,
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
  // Any other status: the server answered, so surface as a ServerException
  // carrying the body's message if we can find one. (404 not-found lands here.)
  return new ServerException(serverMessage(e) ?? \`Server returned \${status}\`, { cause: e });
}

// toAppException wraps a raw data-source operation; on ANY throw it upgrades
// the unknown value into a typed exception (idempotent if already one).
export function toAppException(error: unknown): AppException {
  if (error instanceof AppException) return error;          // already typed
  if (isHttpErrorResponse(error))    return httpErrorToException(error);
  if (error instanceof TypeError)    return new NetworkException(error.message, { cause: error });
  if (error instanceof SyntaxError)  return new ServerException('Invalid response format', { cause: error });
  return new ServerException('Unexpected error', { cause: error });
}`,
  classify: `// src/core/error-handling/classify.ts — the component's presentation decision
// in one shared, pure place. The data access throws; THIS decides how it renders.
export function classifyError(e: unknown): ClassifiedError {
  const message = e instanceof Error ? e.message : String(e);
  if (e instanceof TimeoutException || e instanceof NetworkException)
    return { kind: 'network', severity: 'critical', message };
  if (e instanceof AuthException)
    return { kind: 'auth', severity: 'warning', message };
  if (e instanceof AppDatabaseException)
    return { kind: 'database', severity: 'critical', message };
  // ServerException and anything untyped.
  return { kind: e instanceof Error && e.name === 'ServerException' ? 'server' : 'unknown',
           severity: 'critical', message };
}

// errorCauseChain walks the standard Error.cause chain (oldest first) —
// the debugging narrative for logs, replacing any custom Failure chain:
errorCauseChain(new AppDatabaseException('Cache fallback failed',
  { cause: new NetworkException('No internet connection') }));
// → "NetworkException: No internet connection
//     → caused by: AppDatabaseException: Cache fallback failed"`,
  severityMap: `caught in the component          → classifyError         severity
─────────────────────────────    ────────────────────   ─────────
NetworkException / Timeout       network                critical
ServerException (5xx + 4xx)      server                 critical
AuthException (401 / 403)        auth                   warning
AppDatabaseException             database               critical
anything untyped                 unknown                critical

Severity is a PRESENTATION DECISION the component makes when it catches — not a
property travelling inside the error. classifyError is that decision in one
shared pure function; a screen may always override it for its own context.`,
  interceptor: `// src/core/interceptors/retry.interceptor.ts — functional HttpInterceptorFn.
// Idempotent-only, exponential full-jitter, never retries errors that are
// already typed AppExceptions (they are intentional, not transient). On
// exhaustion the error is mapped to a typed AppException via the shared
// httpErrorToException mapping, so callers only ever handle one shape.
const IDEMPOTENT_METHODS = new Set(['get', 'head', 'options', 'put', 'delete']);
const MAX_RETRIES = 2;
const BASE_DELAY_MS = 200;

export const retryInterceptor: HttpInterceptorFn = (req, next) => {
  let attempt = 0;
  const attemptRequest = (currentReq) =>
    next(currentReq).pipe(
      catchError((error: unknown) => {
        if (error instanceof AppException)      return throwError(() => error); // never retry
        if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
        const exception = httpErrorToException(error);
        const retryable =
          IDEMPOTENT_METHODS.has(currentReq.method.toLowerCase()) &&
          isTransient(exception);              // NetworkException / TimeoutException only
        if (retryable && attempt < MAX_RETRIES) {
          attempt += 1;
          return timer(jitteredDelay(attempt))  // random(0, base * 2^(attempt-1))
            .pipe(concatMap(() => attemptRequest(currentReq)));
        }
        return throwError(() => exception);     // typed → caller
      }),
    );
  return attemptRequest(req);
};`,
  causeChain: `// The standard Error.cause carries the compound story — no custom type needed.
// PostsService builds the chained cache error (the cache was the last resort
// and it failed, so there is nothing left to show):
throw new AppDatabaseException('Cache fallback failed after a fetch error', {
  cause: upstream,   // the original NetworkException / ServerException
});

// What logs/debugging then see (errorCauseChain + console.error):
//   NetworkException: Simulated no internet connection
//     → caused by: AppDatabaseException: Cache fallback failed after a fetch error
//
// And a stale-cache SUCCESS carries its context as a signal, not a value:
postsService.notice.set('Showing posts from the cache — the live fetch just failed.');`,
  consume: `// A component catches the typed error and decides the treatment, exactly the
// way this screen's demos do. The view imports neither HttpClient nor a DTO —
// only PostsService and the shared classifier.
private readonly postsService = inject(PostsService);   // the ONE seam
readonly state = signal<DemoState>({ status: 'idle', posts: [], notice: null, error: null });

async run(): Promise<void> {
  this.state.set({ status: 'loading', posts: [], notice: null, error: null });
  try {
    const posts = await this.postsService.getPosts();
    // Success — optionally a NON-BLOCKING notice (offline-first stale cache).
    this.state.set({ status: 'success', posts, notice: this.postsService.notice(), error: null });
  } catch (e) {
    // Thrown — blocking. classifyError decides kind/severity; critical renders
    // the full-screen <ui-show-error/> with a Retry.
    this.state.set({ status: 'error', posts: [], notice: null, error: classifyError(e) });
  }
}

// template:
// @switch (state().status) {
//   @case ('error') {
//     <ui-show-error
//       [message]="state().error!.message"
//       [severity]="state().error!.severity"   // critical  → blocking
//       [kind]="state().error!.kind"
//       (retry)="run()" />
//   }
//   @case ('success') {
//     @if (state().notice) { <warning-banner .../> }   // non-blocking
//     <post-list .../>
//   }
// }`,
  contrast: `CONTRAST EXHIBIT — the old AppException → Failure → Result pipeline:

This guide used to teach a TWO-STAGE mapping (technical AppException → semantic
Failure with a severity property) wrapped in a Result<T> union so "failures are
values, not throws". That is the Flutter/Android idiom — in TypeScript/Angular it
buys a .ok-narrowing at every call site and a second vocabulary to maintain.
The Angular-standard equivalents:

• Two-stage mapping      → ONE typed exception stage; Error.cause chains the
                           story. classifyError is the presentation decision.
• Result envelope        → try/catch: the language's error channel, ergonomic
                           with async/await and RxJS catchError alike.
• severity-on-the-value  → severity chosen by the catching component
                           (classifyError), overridable per screen.
• Failure.chain          → errorCauseChain(error) over the standard .cause.

See the API-handling screen for the full framed exhibit.`,
};

/* -------------------------------------------------------------------------- */
/* Local helpers for the mapping demo's printed output.                        */
/* -------------------------------------------------------------------------- */

function describeCause(cause: unknown): string {
  if (cause instanceof HttpErrorResponse) {
    return `HttpErrorResponse(status ${cause.status})`;
  }
  if (cause instanceof Error) {
    return `${cause.constructor.name}('${cause.message}')`;
  }
  return String(cause);
}
