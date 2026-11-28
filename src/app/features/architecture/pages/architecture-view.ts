import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { SectionWrapper } from '../../../shared/components/section-wrapper/section-wrapper';
import { ContentGroupWrapper } from '../../../shared/components/content-group-wrapper/content-group-wrapper';
import { TextBlock } from '../../../shared/components/text-block/text-block';
import { CodeBlock } from '../../../shared/components/code-block/code-block';
import { Example } from '../../../shared/components/example/example';

/**
 * ArchitectureView — the bird's-eye view of how THIS app's code is organised
 * so it stays maintainable. The companion to ARCHITECTURE.md.
 *
 * "Architecture" here is the rule about which code may depend on which other
 * code. The app follows the Angular ecosystem's own standard shape — folders by
 * feature: `core/` singletons, `shared/` presentational primitives, and
 * `features/<feature>/` owning its routes, pages, and (where it has data) its
 * data-access + domain. Dependencies flow DOWNWARD: features may use core and
 * shared; shared may use core; core depends on nothing app-owned. Screens reach
 * a feature's data only through its service (`inject(PostsService)`), and the
 * posts data-access folder is the one sanctioned cross-feature seam. The payoff
 * is that each folder can change, be swapped, or be tested without the others
 * moving — and a new screen is assembled from existing primitives.
 *
 * This screen is the map; every other screen (API handling, Database handling,
 * Exception handling, Dependency management) is a deep-dive into one seam.
 * Every code excerpt below is the REAL source in src/app.
 *
 * NOTE: the exported `ArchitectureView` is declared at the BOTTOM of this file.
 * Its `imports` reference local helper components (LayerExplorer, ImportChecker,
 * RequestTracer) that are block-scoped declarations — the main component must
 * come AFTER every helper it names so its decorator does not read an
 * uninitialized binding at module-evaluation time (the TDZ rule the other view
 * screens follow).
 */

/* -------------------------------------------------------------------------- */
/* Shared folder vocabulary (const-object + literal union — NEVER enum).      */
/* -------------------------------------------------------------------------- */

/** The folders, top-down as the dependency rule sees them. */
const FOLDERS = {
  app: 'app',
  features: 'features',
  shared: 'shared',
  core: 'core',
} as const;
type Folder = (typeof FOLDERS)[keyof typeof FOLDERS];

/** One folder per card in the explorer. */
interface FolderInfo {
  key: Folder;
  name: string;
  owns: string;
  mayDepend: string;
  mayNotDepend: string;
  files: readonly string[];
}

const FOLDER_INFO: Record<Folder, FolderInfo> = {
  app: {
    key: FOLDERS.app,
    name: 'app/ (shell)',
    owns:
      'The application shell — App (header + drawer + router outlet), app.config.ts (the root providers), app.routes.ts (the lazy feature table), layout/route-paths.ts (URL constants). No feature logic.',
    mayDepend:
      'features/ (to route to them lazily), core/ (config + interceptors + DI wiring). The NgRx teaching demos are registered here app-wide so their screens can inject the Store.',
    mayNotDepend:
      'Data-access internals of any feature. The shell wires providers; it never reaches into a feature folder beyond its public routes file and the teaching-demo registrations.',
    files: [
      'app/app.config.ts',
      'app/app.routes.ts',
      'app/app.ts (+ app.html/app.scss)',
      'app/layout/route-paths.ts',
    ],
  },
  features: {
    key: FOLDERS.features,
    name: 'features/<feature>/',
    owns:
      'A capability and everything it owns: its lazy routes file, its pages, its feature-local ui/ pieces, and — when it owns data — its data-access + domain (see features/posts: PostsService, the PostsApi/PostsDb contracts, the DTO, the fakes, providePosts).',
    mayDepend:
      'core/ (config, errors, scenario), shared/ (primitives), and its OWN subfolders. Cross-feature, exactly one seam is sanctioned: features/posts data-access + domain, consumed as inject(PostsService) + the Post model.',
    mayNotDepend:
      "Another feature's pages/ui/routes, transport concretes (HttpClient, DTO, Dexie, PostsApiService/PostsDbService) — a screen injects the service, and the documented teaching zones are the only exceptions.",
    files: [
      'features/posts/{domain/post.ts, data-access/*}',
      'features/api-handling/pages/api-handling-view.ts',
      'features/state-management/pages/ngrx/ (page + teaching demo)',
      'features/ui/{ui.routes.ts, pages/*}',
    ],
  },
  shared: {
    key: FOLDERS.shared,
    name: 'shared/',
    owns:
      'Presentational primitives reused across every screen — section-wrapper, text-block, code-block, example, content-group-wrapper, link-card, show-error, theme-toggle, hub-view, placeholder — plus the design system (tokens.css + ThemeService). Standalone, OnPush, input()/output() only.',
    mayDepend:
      'core/ and the platform. Components take inputs and emit outputs — they fetch nothing and know no feature.',
    mayNotDepend:
      'features/ — a shared primitive must stay useful to every feature, so it can never know one exists. No data access, no store, no feature-specific routes.',
    files: [
      'shared/components/{section-wrapper,text-block,code-block,…}',
      'shared/design-system/tokens.css',
      'shared/design-system/theme.service.ts',
    ],
  },
  core: {
    key: FOLDERS.core,
    name: 'core/',
    owns:
      'App-wide singletons: AppConfig (+ APP_CONFIG token), Logger, the typed-error vocabulary (exceptions + http-error mapping + classify), the functional retry interceptor, ScenarioService (dev failure injection), analytics beacons.',
    mayDepend:
      'The platform only (@angular/core, @angular/common/http, rxjs) — plus nothing app-owned.',
    mayNotDepend:
      'features/ and shared/. core is the bottom layer; if it needs a feature, the design is upside down.',
    files: [
      'core/config/{app-config,index,logger}.ts',
      'core/error-handling/{exceptions,http-error,classify,stringify}.ts',
      'core/interceptors/retry.interceptor.ts',
      'core/scenario/scenario.service.ts',
      'core/di/tokens.ts  ← APP_CONFIG',
    ],
  },
};

const FOLDER_ORDER: readonly Folder[] = [
  FOLDERS.app,
  FOLDERS.features,
  FOLDERS.shared,
  FOLDERS.core,
];

/* -------------------------------------------------------------------------- */
/* Local live demos — declared BEFORE the exported view (TDZ rule).           */
/* -------------------------------------------------------------------------- */

/**
 * LayerExplorer — CENTERPIECE #1. The dependency rule as a clickable contract.
 * Selecting a folder card shows what it owns, what it may depend on, what it is
 * forbidden from depending on, and the real files in it. The "may NOT depend
 * on" line is the rule that keeps the architecture from rotting.
 */
@Component({
  selector: 'app-arch-layer-explorer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  template: `
    <div class="explorer">
      <div class="cards">
        @for (layer of order; track layer) {
          <button
            type="button"
            class="card"
            [class.is-active]="selected() === layer"
            (click)="select(layer)"
          >
            <span class="card-name">{{ info(layer).name }}</span>
            <span class="card-hint">
              {{ selected() === layer ? 'selected' : 'tap to view' }}
            </span>
          </button>
        }
      </div>

      @if (info(selected()); as l) {
        <div class="contract">
          <div class="field">
            <p class="field-label">Owns</p>
            <p class="field-value">{{ l.owns }}</p>
          </div>
          <div class="field field--allow">
            <p class="field-label">May depend on</p>
            <p class="field-value">{{ l.mayDepend }}</p>
          </div>
          <div class="field field--deny">
            <p class="field-label">May NOT depend on</p>
            <p class="field-value">{{ l.mayNotDepend }}</p>
          </div>
          <div class="files">
            <p class="field-label">Real files</p>
            <div class="file-list">
              @for (f of l.files; track f) {
                <span class="file">{{ f }}</span>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .explorer {
        display: flex;
        flex-direction: column;
        gap: var(--space-sm);
      }
      .cards {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
        gap: var(--space-xs);
      }
      .card {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-xxs);
        padding: var(--space-sm);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface-variant);
        text-align: left;
        cursor: pointer;
        transition:
          border-color 120ms ease,
          background 120ms ease;
      }
      .card:hover {
        background: var(--color-surface);
      }
      .card.is-active {
        border-color: var(--color-primary);
        background: var(--color-surface);
        box-shadow: var(--shadow-button-card);
      }
      .card-name {
        font-family: var(--font-mono);
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--color-on-surface);
      }
      .card.is-active .card-name {
        color: var(--color-primary);
      }
      .card-hint {
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .contract {
        display: flex;
        flex-direction: column;
        gap: var(--space-sm);
        padding: var(--space-md);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface);
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: var(--space-xxs);
        border-left: 3px solid transparent;
        padding-left: var(--space-sm);
      }
      .field--allow {
        border-left-color: var(--color-secondary);
      }
      .field--deny {
        border-left-color: var(--color-critical);
      }
      .field-label {
        margin: 0;
        font-size: var(--text-overline);
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-on-surface-variant);
      }
      .field-value {
        margin: 0;
        font-size: var(--text-body-sm);
        line-height: 1.6;
        color: var(--color-on-surface);
      }
      .files {
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
      }
      .file-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-xxs);
        padding: var(--space-sm);
        border-radius: var(--radius-md);
        background: var(--color-surface-variant);
      }
      .file {
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        color: var(--color-on-surface);
      }
    `,
  ],
})
class LayerExplorer {
  private readonly _selected = signal<Folder>(FOLDERS.features);
  readonly selected = this._selected.asReadonly();
  readonly order = FOLDER_ORDER;

  info(layer: Folder): FolderInfo {
    return FOLDER_INFO[layer];
  }

  select(layer: Folder): void {
    this._selected.set(layer);
  }
}

/* -------------------------------------------------------------------------- */
/* CENTERPIECE #2 — the import-rule checker.                                  */
/* -------------------------------------------------------------------------- */

/** Maps an import path to the folder/category it belongs to. Pure. */
function categoriseImport(rawPath: string): Folder | 'angular' | 'external' {
  // Strip relative prefixes ('./', '../') so paths from anywhere resolve.
  const path = rawPath.replace(/^(\.\.\/)+/, '').replace(/^\.\//, '');
  if (path.startsWith('core/')) return FOLDERS.core;
  if (path.startsWith('shared/')) return FOLDERS.shared;
  if (path.startsWith('features/')) return FOLDERS.features;
  if (path.startsWith('layout/')) return FOLDERS.app;
  if (
    path.startsWith('@angular/') ||
    path.startsWith('rxjs') ||
    path.startsWith('dexie') ||
    path.startsWith('@ngrx/')
  ) {
    return 'angular';
  }
  return 'external';
}

interface Verdict {
  legal: boolean;
  reason: string;
}

/**
 * The dependency rule encoded as a pure function. Given the folder of the FILE
 * doing the importing and the path it imports, decide legality.
 *
 * Invariants (from ARCHITECTURE.md, enforced by
 * src/architecture-invariants.spec.ts): core is the bottom layer; shared never
 * knows features; a feature never imports another feature — except the
 * sanctioned posts data-access/domain seam.
 */
function classifyImport(sourceFolder: Folder, rawPath: string): Verdict {
  const category = categoriseImport(rawPath);

  switch (sourceFolder) {
    case FOLDERS.core: {
      if (category === FOLDERS.features || category === FOLDERS.shared) {
        return {
          legal: false,
          reason:
            'core/ is the bottom layer — it may never import a feature or a shared component, or the dependency arrow points the wrong way.',
        };
      }
      return {
        legal: true,
        reason: 'The platform + its own modules — core is allowed everything else.',
      };
    }

    case FOLDERS.shared: {
      if (category === FOLDERS.features) {
        return {
          legal: false,
          reason:
            'A shared primitive must stay useful to every feature — it can never know a feature exists. Take inputs, emit outputs.',
        };
      }
      return {
        legal: true,
        reason: 'core/ + the platform — exactly what a presentational primitive may use.',
      };
    }

    case FOLDERS.features: {
      if (category === FOLDERS.features) {
        const target = rawPath.replace(/^(\.\.\/)+/, '');
        const sanctioned =
          /^features\/posts\/(data-access|domain)\//.test(target) ||
          /^posts\/(data-access|domain)\//.test(target);
        return sanctioned
          ? {
              legal: true,
              reason:
                'The sanctioned cross-feature seam: the posts data-access/domain, consumed as inject(PostsService) + the Post model.',
            }
          : {
              legal: false,
              reason:
                'A feature never imports another feature — compose through shared/ or the posts seam instead, or move the code into shared/.',
            };
      }
      return {
        legal: true,
        reason: 'core/, shared/, its own folders, and the platform — what a feature is for.',
      };
    }

    case FOLDERS.app: {
      return {
        legal: true,
        reason:
          'The shell may route to features and wire core providers — but it never reaches into feature internals beyond that.',
      };
    }
  }
}

/** A sample import line the checker can classify. */
interface SampleImport {
  readonly id: string;
  readonly label: string;
  readonly code: string;
  readonly path: string;
}

/** Realistic sample imports drawn from this app's actual modules. */
const SAMPLE_IMPORTS: readonly SampleImport[] = [
  {
    id: 'feature-core',
    label: 'feature → core/di tokens',
    code: `import { APP_CONFIG } from '../../../core/di/tokens';`,
    path: '../../../core/di/tokens',
  },
  {
    id: 'feature-shared',
    label: 'feature → shared/components',
    code: `import { SectionWrapper } from '../../../shared/components/section-wrapper/section-wrapper';`,
    path: '../../../shared/components/section-wrapper/section-wrapper',
  },
  {
    id: 'feature-posts-seam',
    label: 'feature → posts data-access (the sanctioned seam)',
    code: `import { PostsService } from '../../posts/data-access/posts.service';`,
    path: '../../posts/data-access/posts.service',
  },
  {
    id: 'feature-other-feature',
    label: "feature → another feature's pages",
    code: `import { ArchitectureView } from '../architecture/pages/architecture-view';`,
    path: '../architecture/pages/architecture-view',
  },
  {
    id: 'feature-dto',
    label: 'feature → posts DTO (banned concrete)',
    code: `import type { PostDTO } from '../../posts/data-access/post.dto';`,
    path: '../../posts/data-access/post.dto',
  },
  {
    id: 'feature-http',
    label: 'feature → HttpClient (banned in screens)',
    code: `import { HttpClient } from '@angular/common/http';`,
    path: '@angular/common/http',
  },
  {
    id: 'shared-feature',
    label: 'shared → a feature component',
    code: `import { ArchitectureView } from '../../features/architecture/pages/architecture-view';`,
    path: '../../features/architecture/pages/architecture-view',
  },
  {
    id: 'core-feature',
    label: 'core → features/posts',
    code: `import { PostsService } from '../../features/posts/data-access/posts.service';`,
    path: '../../features/posts/data-access/posts.service',
  },
  {
    id: 'core-angular',
    label: 'core → @angular/common/http',
    code: `import { HttpInterceptorFn } from '@angular/common/http';`,
    path: '@angular/common/http',
  },
  {
    id: 'shared-core',
    label: 'shared → core',
    code: `import { RoutePaths } from '../../layout/route-paths';`,
    path: '../../layout/route-paths',
  },
];

@Component({
  selector: 'app-arch-import-checker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  template: `
    <div class="checker">
      <div class="source">
        <p class="source-label">
          You are editing a file in folder:
        </p>
        <div class="source-chips">
          @for (layer of order; track layer) {
            <button
              type="button"
              class="chip"
              [class.is-active]="sourceLayer() === layer"
              (click)="pick(layer)"
            >
              {{ folderLabel(layer) }}
            </button>
          }
        </div>
        <p class="source-hint">
          {{ info(sourceLayer()).mayDepend }}
        </p>
      </div>

      <div class="rows">
        @for (s of samples; track s.id) {
          @let v = verdict(s);
          <div class="row" [class.is-legal]="v.legal" [class.is-illegal]="!v.legal">
            <div class="row-head">
              <span class="badge">{{ v.legal ? 'LEGAL' : 'ILLEGAL' }}</span>
              <span class="row-label">{{ s.label }}</span>
            </div>
            <pre class="row-code"><code>{{ s.code }}</code></pre>
            <p class="row-reason">{{ v.reason }}</p>
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .checker {
        display: flex;
        flex-direction: column;
        gap: var(--space-md);
      }
      .source {
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
        padding: var(--space-sm) var(--space-md);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface-variant);
      }
      .source-label {
        margin: 0;
        font-size: var(--text-overline);
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-on-surface-variant);
      }
      .source-chips {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-xs);
      }
      .chip {
        padding: var(--space-xxs) var(--space-sm);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-pill);
        background: var(--color-surface);
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        color: var(--color-on-surface);
        cursor: pointer;
        transition: all 120ms ease;
      }
      .chip:hover {
        border-color: var(--color-on-surface-variant);
      }
      .chip.is-active {
        border-color: var(--color-primary);
        color: var(--color-primary);
        background: var(--color-surface);
      }
      .source-hint {
        margin: 0;
        font-size: var(--text-caption);
        line-height: 1.6;
        color: var(--color-on-surface-variant);
      }
      .rows {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
        gap: var(--space-xs);
      }
      .row {
        display: flex;
        flex-direction: column;
        gap: var(--space-xxs);
        padding: var(--space-sm);
        border: 1px solid var(--color-outline);
        border-left-width: 3px;
        border-radius: var(--radius-md);
        background: var(--color-surface);
      }
      .row.is-legal {
        border-left-color: var(--color-secondary);
      }
      .row.is-illegal {
        border-left-color: var(--color-critical);
      }
      .row-head {
        display: flex;
        align-items: center;
        gap: var(--space-xs);
      }
      .badge {
        padding: var(--space-xxs) var(--space-xs);
        border-radius: var(--radius-pill);
        font-size: var(--text-overline);
        font-weight: 700;
        letter-spacing: 0.06em;
      }
      .is-legal .badge {
        background: var(--color-secondary);
        color: var(--color-on-secondary);
      }
      .is-illegal .badge {
        background: var(--color-critical);
        color: var(--color-on-error);
      }
      .row-label {
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .row-code {
        margin: 0;
        padding: var(--space-xs) var(--space-sm);
        border-radius: var(--radius-sm);
        background: var(--color-surface-variant);
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        line-height: 1.5;
        color: var(--color-on-surface);
        overflow-x: auto;
        white-space: pre;
      }
      .row-reason {
        margin: 0;
        font-size: var(--text-caption);
        line-height: 1.6;
        color: var(--color-on-surface-variant);
      }
    `,
  ],
})
class ImportChecker {
  readonly order = FOLDER_ORDER;
  readonly samples = SAMPLE_IMPORTS;
  private readonly _sourceLayer = signal<Folder>(FOLDERS.features);
  readonly sourceLayer = this._sourceLayer.asReadonly();

  info(layer: Folder): FolderInfo {
    return FOLDER_INFO[layer];
  }

  folderLabel(layer: Folder): string {
    return layer === FOLDERS.features
      ? 'features/x/'
      : layer === FOLDERS.app
        ? 'app/'
        : `${layer}/`;
  }

  pick(layer: Folder): void {
    this._sourceLayer.set(layer);
  }

  verdict(sample: SampleImport): Verdict {
    return classifyImport(this._sourceLayer(), sample.path);
  }
}

/* -------------------------------------------------------------------------- */
/* CENTERPIECE #3 — the request-flow tracer.                                  */
/* -------------------------------------------------------------------------- */

interface TraceStep {
  readonly layer: Folder;
  readonly title: string;
  readonly file: string;
  readonly detail: string;
}

const SUCCESS_STEPS: readonly TraceStep[] = [
  {
    layer: FOLDERS.app,
    title: 'Route → page component',
    file: 'features/<feature>/<feature>.routes.ts',
    detail:
      "app.routes.ts lazy-loads the feature's routes file; the page component mounts. A (click) handler calls inject(PostsService).getPosts() and stores the resolved posts in a signal.",
  },
  {
    layer: FOLDERS.features,
    title: 'PostsService — the caching policy',
    file: 'features/posts/data-access/posts.service.ts',
    detail:
      'Remote-first: fetch from PostsApi, write through to PostsDb (best-effort), return mapped domain posts. On any fetch failure, fall back to the cache.',
  },
  {
    layer: FOLDERS.features,
    title: 'PostsApi — the transport',
    file: 'features/posts/data-access/posts-api.ts',
    detail:
      'The bound implementation (FakePostsApi in dev, PostsApiService live) calls HttpClient, validates the payload into PostDTOs, and THROWS typed exceptions on anything unexpected.',
  },
  {
    layer: FOLDERS.core,
    title: 'Interceptors + error mapping',
    file: 'core/interceptors/retry.interceptor.ts · core/error-handling/http-error.ts',
    detail:
      'retryInterceptor retries idempotent transient failures with full jitter; when it gives up (or the error is not transient) it maps the HttpErrorResponse to a typed AppException via the shared httpErrorToException.',
  },
  {
    layer: FOLDERS.features,
    title: 'Cache fallback + notice',
    file: 'features/posts/data-access/posts.service.ts',
    detail:
      'On failure the service reads PostsDb (Dexie/IndexedDB): a hit serves stale posts plus the non-blocking notice signal; a miss re-throws the original typed error; a failing cache read chains an AppDatabaseException over the upstream via Error.cause.',
  },
  {
    layer: FOLDERS.app,
    title: 'Render',
    file: 'component template (@switch on status)',
    detail:
      'The component catches typed errors, classifies them (classifyError → kind/severity/message) and renders: the post list, the non-blocking notice banner, or <ui-show-error/> with Retry.',
  },
];

const FAILURE_THROW: TraceStep = {
  layer: FOLDERS.features,
  title: 'The transport throws',
  file: 'features/posts/data-access/posts-api.ts',
  detail:
    "The fetch fails: the retry interceptor maps the exhausted HttpErrorResponse to a typed NetworkException, which the data access re-throws — the platform's error channel, not a wrapped value.",
};

const FAILURE_CATCH: TraceStep = {
  layer: FOLDERS.app,
  title: 'The component catches + decides',
  file: 'features/<feature>/pages/<page>-view.ts',
  detail:
    'try/catch around getPosts(): classifyError(e) turns the caught typed error into {kind, severity, message}; severity critical renders the blocking <ui-show-error/>. No Result envelope, no second Failure type.',
};

@Component({
  selector: 'app-arch-request-tracer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  template: `
    <div class="tracer">
      <div class="controls">
        <button
          type="button"
          class="btn btn--primary"
          (click)="run()"
          [disabled]="running()"
        >
          {{ active() === -1 ? 'Run request' : 'Re-run' }}
        </button>
        <button type="button" class="btn" (click)="reset()">Reset</button>
        <label class="toggle">
          <input
            type="checkbox"
            [checked]="injectFailure()"
            (change)="toggleFailure($event)"
          />
          <span>inject a network failure</span>
        </label>
      </div>

      <ol class="steps">
        @for (step of steps(); track $index) {
          @let i = $index;
          @let done = i <= active();
          @let isActive = i === active();
          <li
            class="step"
            [class.is-active]="isActive"
            [class.is-done]="done && !isActive"
            [class.is-pending]="!done"
          >
            <div class="step-head">
              <span class="step-no" [class.is-done]="done">
                {{ done ? '✓' : i + 1 }}
              </span>
              <span class="step-layer">{{ stepLabel(step.layer) }}</span>
              <span class="step-title">{{ step.title }}</span>
            </div>
            <span class="step-file">{{ step.file }}</span>
            @if (isActive) {
              <span class="step-detail">{{ step.detail }}</span>
            }
          </li>
        }
      </ol>

      <p class="caption">{{ caption() }}</p>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .tracer {
        display: flex;
        flex-direction: column;
        gap: var(--space-md);
      }
      .controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-xs);
      }
      .btn {
        padding: var(--space-xxs) var(--space-sm);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface);
        color: var(--color-on-surface);
        font-size: var(--text-body-sm);
        cursor: pointer;
        transition: background 120ms ease;
      }
      .btn:hover {
        background: var(--color-surface-variant);
      }
      .btn--primary {
        border-color: var(--color-primary);
        background: var(--color-primary);
        color: var(--color-on-primary);
      }
      .btn--primary:hover {
        background: var(--color-primary-container);
      }
      .btn--primary:disabled {
        opacity: 0.5;
        cursor: default;
      }
      .toggle {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xs);
        margin-left: var(--space-xs);
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .toggle input {
        accent-color: var(--color-primary);
      }
      .steps {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
      }
      .step {
        display: flex;
        flex-direction: column;
        gap: var(--space-xxs);
        padding: var(--space-sm);
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-md);
        background: var(--color-surface-variant);
        transition: all 180ms ease;
      }
      .step.is-pending {
        opacity: 0.55;
      }
      .step.is-done {
        background: var(--color-surface);
        border-color: var(--color-outline);
      }
      .step.is-active {
        background: var(--color-surface);
        border-color: var(--color-primary);
        box-shadow: var(--shadow-button-card);
      }
      .step-head {
        display: flex;
        align-items: center;
        gap: var(--space-sm);
      }
      .step-no {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        border: 1px solid var(--color-outline);
        border-radius: var(--radius-pill);
        font-family: var(--font-mono);
        font-size: 11px;
        color: var(--color-on-surface-variant);
        flex-shrink: 0;
      }
      .step-no.is-done {
        border-color: var(--color-primary);
        background: var(--color-primary);
        color: var(--color-on-primary);
      }
      .step-layer {
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        font-weight: 600;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--color-on-surface-variant);
      }
      .is-active .step-layer {
        color: var(--color-primary);
      }
      .step-title {
        font-size: var(--text-body-sm);
        font-weight: 600;
        color: var(--color-on-surface);
      }
      .step-file {
        padding-left: 28px;
        font-family: var(--font-mono);
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
      .step-detail {
        padding-left: 28px;
        font-size: var(--text-body-sm);
        line-height: 1.6;
        color: var(--color-on-surface);
      }
      .caption {
        margin: 0;
        font-size: var(--text-caption);
        color: var(--color-on-surface-variant);
      }
    `,
  ],
})
class RequestTracer {
  private readonly _active = signal(-1);
  private readonly _running = signal(false);
  private readonly _injectFailure = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly destroyRef = inject(DestroyRef);

  readonly active = this._active.asReadonly();
  readonly running = this._running.asReadonly();
  readonly injectFailure = this._injectFailure.asReadonly();

  constructor() {
    // If the component is unmounted mid-trace, cancel the pending tick so the
    // recursive setTimeout chain doesn't fire on a destroyed instance.
    this.destroyRef.onDestroy(() => {
      if (this.timer) clearTimeout(this.timer);
    });
  }

  /** Steps depend on the inject-failure toggle (inserts the throw + catch). */
  readonly steps = computed<readonly TraceStep[]>(() => {
    if (this._injectFailure()) {
      return [
        ...SUCCESS_STEPS.slice(0, 3),
        FAILURE_THROW,
        ...SUCCESS_STEPS.slice(4),
        FAILURE_CATCH,
      ];
    }
    return SUCCESS_STEPS;
  });

  readonly caption = computed(() => {
    const active = this._active();
    const steps = this.steps();
    if (active === -1) {
      return 'Press "Run request" to walk the request down through the shell → the feature → core and back.';
    }
    if (active >= steps.length - 1) {
      return this._injectFailure()
        ? 'Done — the typed error was thrown by the data access and caught by the component, which classified it and rendered the blocking treatment.'
        : 'Done — the posts resolved and rendered. Each folder only knew about the seams below it.';
    }
    return `Crossing the ${steps[active]?.layer ?? '?'}/ boundary…`;
  });

  run(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this._active.set(0);
    this._running.set(true);
    this.tick();
  }

  reset(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this._running.set(false);
    this._active.set(-1);
  }

  toggleFailure(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this._injectFailure.set(checked);
    this.reset();
  }

  stepLabel(layer: Folder): string {
    return layer === FOLDERS.features ? 'features' : layer;
  }

  private tick(): void {
    if (!this._running()) return;
    const steps = this.steps();
    if (this._active() >= steps.length - 1) {
      this._running.set(false);
      return;
    }
    this.timer = setTimeout(() => {
      this._active.update((a) => a + 1);
      this.tick();
    }, 850);
  }
}

/* -------------------------------------------------------------------------- */
/* The exported view — declared AFTER the local demos (TDZ rule).             */
/* -------------------------------------------------------------------------- */

@Component({
  selector: 'app-architecture-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionWrapper,
    ContentGroupWrapper,
    TextBlock,
    CodeBlock,
    Example,
    LayerExplorer,
    ImportChecker,
    RequestTracer,
  ],
  templateUrl: './architecture-view.html',
  styleUrl: './architecture-view.scss',
})
export class ArchitectureView {
  /** Code listings rendered by the page's CodeBlocks (REAL source excerpts). */
  readonly snippets = SNIPPETS;
}

/* -------------------------------------------------------------------------- */
/* Code listings shown in the page's <ui-code-block> elements.                */
/* All excerpts are the REAL source in src/app.                               */
/* -------------------------------------------------------------------------- */

const SNIPPETS = {
  layerMap: `app/        the shell — bootstrap providers, the lazy feature table, route constants
features/   one folder per capability — its routes, its pages, and (when it has
            data) its data-access + domain. features/posts is the shared data story.
shared/     presentational primitives every screen reuses + the design system
core/       app-wide singletons — config, DI token, typed-error mapping, retry
            interceptor, failure-injection scenario, analytics`,
  layerOneLiners: `app      → "how the app boots and which routes exist"
features → "what this capability does — screen, routes, and its own data access"
shared   → "reusable pieces that take inputs and emit outputs"
core     → "the plumbing every layer shares (config, errors, interceptors)"`,
  depRuleAscii: `        ┌──────────────────────────────────────────────┐
        │  app/   (shell: bootstrap, lazy route table)  │  routes to features,
        │    └───────────────────────────────────────────┘  wires core providers
        │       ┌─────────────────────────────────────┐     │
        │       │  features/<feature>/                 │     │  pages + routes
        │       │    pages/  ui/  <feature>.routes.ts  │     │  (+ data-access/
        │       │    data-access/  domain/ (posts)     │     │   domain when it
        │       │    └───────────────────────────────┐ │     │   owns data)
        │       │       ┌─────────────────────────┐  │     │
        │       │       │  shared/  (primitives +  │  │     │  inputs in,
        │       │       │  design system)          │  │     │  outputs out
        │       │       │    └───────────────────┐ │ │     │
        │       │       │    │  core/  (config,   │ │ │     │  the bottom layer —
        │       │       │    │  errors, interceptors│ │     │  depends on nothing
        │       │       │    │  scenario, tokens)   │ │     │  app-owned
        │       │       │    └───────────────────┘ │ │     │
        │       │       └─────────────────────────┘  │     │
        │       └─────────────────────────────────────┘     │
        └──────────────────────────────────────────────┘
   dependency direction: arrows point DOWNWARD (app → features → shared → core).
   the ONE cross-feature seam: features/posts data-access + domain, consumed via
   inject(PostsService). Enforced by src/architecture-invariants.spec.ts.`,
  folderTree: `src/app/
├── app.config.ts                # root providers: router, HttpClient+interceptors,
│                                #   providePosts(createAppConfig(environment)),
│                                #   NgRx teaching demos (todos store/effects)
├── app.routes.ts                # lazy feature table — loadChildren per feature
├── layout/route-paths.ts        # URL constants shared by shell + hubs
│
├── core/                        # app-wide singletons
│   ├── config/                  #   AppConfig (typed), createAppConfig, Logger
│   ├── di/tokens.ts             #   APP_CONFIG InjectionToken
│   ├── error-handling/          #   exceptions, http-error mapping, classify
│   ├── interceptors/            #   retry.interceptor.ts (HttpInterceptorFn)
│   ├── scenario/                #   ScenarioService — dev failure injection
│   └── analytics/               #   Umami + Faro beacon loaders
│
├── shared/                      # presentational primitives
│   ├── components/              #   section-wrapper, code-block, example,
│   │                            #   show-error, theme-toggle, hub-view, …
│   └── design-system/           #   tokens.css + ThemeService signal
│
└── features/                    # one folder per capability
    ├── posts/                   # THE data feature (consumed by the demos)
    │   ├── domain/post.ts       #   Post — the model the UI consumes
    │   └── data-access/         #   PostsService, PostsApi/PostsDb contracts,
    │                            #   fakes, post.dto, providePosts(config)
    ├── home/  about/            # pages/ + <feature>.routes.ts each
    ├── angular-fundamentals/    # pages/ + ui/ (feature-local directive/pipe)
    ├── ui/                      # hub + 7 sub-screens (pages/, one per route)
    ├── state-management/        # hub + signals/ngrx/signal-store/rxjs pages
    └── api-handling/ … best-practices/

Environments stay at src/environments (fileReplacements swaps them per flavour).`,
  serviceExcerpt: `// features/posts/data-access/posts.service.ts — the one seam screens inject.
@Injectable({ providedIn: 'root' })
export class PostsService {
  private readonly api = inject(PostsApi);
  private readonly db = inject(PostsDb);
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
}`,
  apiContractExcerpt: `// features/posts/data-access/posts-api.ts — the contract IS the token.
export abstract class PostsApi {
  abstract getPosts(): Promise<PostDTO[]>;
}
export class PostsApiService extends PostsApi { /* HttpClient impl */ }

// features/posts/data-access/posts.providers.ts — the fake-vs-live binding:
{ provide: PostsApi,
  useFactory: () =>
    config.wiring.remote === 'fake' ? inject(FakePostsApi) : inject(PostsApiService) }`,
  errorExcerpt: `// core/error-handling — ONE error stage + ONE presentation decision.
// http-error.ts: HttpErrorResponse → typed exception (status-based table).
export function httpErrorToException(e: HttpErrorResponse): AppException { … }

// classify.ts: the component's presentation decision, in one shared pure place.
export function classifyError(e: unknown): ClassifiedError {
  // NetworkException/Timeout → network/critical · AuthException → warning ·
  // AppDatabaseException → database/critical · untyped → unknown/critical
}

// The component catches and decides:
try {
  const posts = await this.postsService.getPosts();
  this.state.set({ status: 'success', posts, notice: this.postsService.notice(), error: null });
} catch (e) {
  this.state.set({ status: 'error', posts: [], notice: null, error: classifyError(e) });
}`,
  providersExcerpt: `// features/posts/data-access/posts.providers.ts — the feature's composition root.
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
      useFactory: () => (useFakeDb ? inject(FakePostsDb) : inject(PostsDbService)) },
    ...(useFakeDb ? [FakePostsDb] : [PostsDbService]),
  ]);
}

// app.config.ts wires it once, at the root:
providers: [
  provideRouter(routes, withPreloading(PreloadAllModules)),
  provideHttpClient(withInterceptors([retryInterceptor])),
  providePosts(createAppConfig(environment)),
  // …NgRx teaching demos
]`,
  routesExcerpt: `// app.routes.ts — one lazy feature per route subtree (loadChildren).
{ path: 'ui', loadChildren: () =>
    import('./features/ui/ui.routes').then(m => m.UI_ROUTES) },
{ path: 'api-handling', loadChildren: () =>
    import('./features/api-handling/api-handling.routes').then(m => m.API_HANDLING_ROUTES) },

// features/ui/ui.routes.ts — the feature owns its subtree (hub + sub-screens):
export const UI_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./pages/ui-hub').then(m => m.UiHubView), title: 'UI' },
  { path: 'styling/css', loadComponent: () => import('./pages/css-view').then(m => m.CssView), title: 'CSS' },
  // …
];`,
  consumeExcerpt: `// A screen resolves data ONLY through the posts seam — never a transport
// concrete. The same component runs unchanged against the fake (dev) or the
// live REST backend (staging); the abstract-class binding abstracts which one.
@Component({ /* … */ })
class PostsDemo {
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
}`,
  flowTrace: `// Trace fetching the posts list from a button press to pixels. Each hop is a
// folder boundary, and each boundary has a reason: the page stays free of
// fetching details, the feature owns its policy, core owns the plumbing.

// app/features/<feature>/pages/ — the component owns presentation state.
const posts = await this.postsService.getPosts();    // inject(PostsService)

// features/posts/data-access/ — the feature owns the policy.
const dtos = await this.api.getPosts();              // PostsApi (fake | live)
await this.db.insertPosts(dtos);                     // write-through cache
return dtos.map(dtoToPost);                          // DTO → Post, here

// core/ — the plumbing every layer shares.
retryInterceptor: idempotent-only, full-jitter      // core/interceptors/
httpErrorToException: status → typed exception      // core/error-handling/

// Errors travel by THROWING; the component catches and classifies:
catch (e) { this.state.set({ …, error: classifyError(e) }); }
//   → <ui-show-error [message] [severity] [kind] /> when critical`,
  smartVsPresentational: `Angular-idiomatic component split (this app's convention):

• Smart / page components — resolve data through inject() (the feature's
  services, stores, tokens), own interaction state as signals, and pass data
  DOWN to presentational children. Screens live at features/<feature>/pages/
  and are lazy-loaded through the feature's routes file.

• Presentational / dumb components — take signal inputs (input()), emit events
  via output()/model(), and contain zero data-fetching logic. The shared
  primitives in shared/components/ (section-wrapper, code-block, example,
  show-error, theme-toggle) are all presentational — they are reused across
  every screen precisely because they depend on nothing but their inputs.

• Folder rule — a component used by MORE than one feature lives in
  shared/components/; a component used by ONE feature stays inside that feature
  (features/<feature>/ui/, or colocated with its page — often declared in the
  same file, before the exported view, to satisfy the TDZ rule).`,
  errorPipeline: `The error path crosses folders — but only as THROWN typed errors:

  engine error (HttpClient / IndexedDB / JSON parse)
     │  PostsApiService / PostsDb catch (toAppException)
     ▼
  typed AppException  (Network/Timeout/Server/Auth/AppDatabase — chained via
     │                  the standard Error.cause)
     │  THROWN — the platform's error channel
     ▼
  component catch → classifyError(e) → { kind, severity, message }
     ▼
  critical → full-screen <ui-show-error/>; warning → non-blocking banner

The deep dive is the Exception-handling screen.`,
  payoff: `• Testability — every folder is testable in isolation. The posts data access is
  exercised against fake PostsApi/PostsDb doubles with no network and no DOM
  (posts.service.spec.ts); a page is driven with the real DI tree (TestBed)
  against the fakes. No folder needs the others mounted to be tested.

• Swappability — because screens depend on the abstract-class contracts, the
  same page runs against the live REST API in staging and a canned fake in
  development, selected by ONE field (wiring) at bootstrap. The page never
  changes; providePosts(config) re-wires the bindings.

• Parallel work — the boundary rules let work split along folders. One person
  builds a feature's pages against the posts seam while another evolves the
  posts data access; shared primitives evolve independently because they know
  nothing about features. src/architecture-invariants.spec.ts keeps the rules
  honest on every test run.

• Framework isolation — Angular HTTP, Dexie, and the design system appear in
  exactly one folder each (core/interceptors + features/posts/data-access,
  features/posts/data-access, shared/design-system). If Dexie is replaced by a
  different store, the blast radius is a single data-access file.`,
  contrast: `CONTRAST EXHIBIT — the layer-first template this guide used to ship:

Earlier versions of this guide organised the code as domain/ → data/ → core/ →
ui/ with a use-case class, a repository interface + impl, a DAO layer, and a
Result<T> envelope — a file-for-file port of a Flutter guide's layout. That
shape is idiomatic ON MOBILE (Flutter/Android/iOS official guidance prescribes
the UI/data/domain split); exported to Angular it fights the framework:

• It re-implements what Angular DI already provides (contracts + factories).
• It wraps errors in a Result union when the platform's error channel
  (exceptions + Error.cause) is the idiomatic TS/Angular mechanism.
• It scatters one capability (posts) across four top-level folders, so a
  feature cannot be read, moved, or deleted as a unit.
• It taught the template as "the standard" — the actual Angular standard is
  folders by feature with core/shared/features boundaries (angular.dev, Nx
  guidance, and this app today).

The layer-first tree remains in the git history as the contrast; the code you
are reading is the Angular-standard shape.`,
};
