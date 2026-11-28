# Architecture

This app is a **teaching artifact**: it is itself a small, production-shaped
Angular 22 app whose job is to demonstrate how an Angular codebase is
structured — by following **the Angular ecosystem's own standard architecture**,
not a template imported from another stack. The hard parts — feature-first
folders, DI wiring, error handling — are done the way Angular's docs and mature
community practice prescribe, and this document records *why*. (Earlier versions
of this guide mirrored a sibling Flutter guide's layer-first template —
use cases, repository interface/impl, a `Result` envelope — kept today only as
clearly-framed contrast exhibits inside the app.)

## Docker-first

All tooling (Node, Angular CLI, deps, the test runner) lives **in Docker**. The
host machine only needs Docker. There is intentionally **no `node_modules` on the
host** — install/build/test/serve all run inside the container.

- Dev: `.docker/docker-compose.dev.yml` (HMR dev server on :4200). Prod: `.docker/docker-compose.prod.yml` (nginx on :8080). See `README.md`.
- The dev container (`.docker/Dockerfile.dev`) mounts the project and keeps its
  own `node_modules` in an anonymous volume, so the host stays clean.
- The prod image (`.docker/Dockerfile.prod`) is a two-stage build: Node builds
  the bundle, nginx serves `dist/<app>/browser` on the unprivileged port 8080,
  running fully as the non-root `nginx` user (pid + temp paths relocated to
  `/tmp` via `.docker/nginx/nginx.conf`).

## Layout — folders by feature

The standard Angular shape for a single-app workspace (the Nx equivalent
classifies the same folders as libs by scope and type; the boundary rules are
identical):

```
src/app/
  core/               ← singletons: config, interceptors, error mapping, scenario
    config/             AppConfig built from Angular environment files + Logger
    di/tokens.ts        APP_CONFIG (the one value-shaped InjectionToken)
    error-handling/     typed exceptions, HttpErrorResponse mapping, classifier
    interceptors/       functional retry interceptor (HttpInterceptorFn)
    scenario/           dev-only failure-injection toggles (ScenarioService)
    analytics/          Umami + Faro beacon loaders (self-contained)

  shared/             ← presentational primitives, no feature knowledge
    components/         section-wrapper, text-block, code-block, example,
                        content-group-wrapper, link-card, show-error,
                        theme-toggle, hub-view, placeholder
    design-system/      tokens.css (CSS vars) + ThemeService signal + sizes

  features/           ← one folder per capability; everything it owns
    posts/              the shared posts data story
      domain/post.ts        Post — the model the UI consumes
      data-access/          PostsService + PostsApi/PostsDb contracts + fakes
                            + post.dto + providePosts(config) + getWiring()
    home/  about/  angular-fundamentals/  ts-js-fundamentals/  ui/
    lifecycle/  navigation/  state-management/  api-handling/
    database-handling/  exception-handling/  dependency-management/
    architecture/  testing/  debugging/  environments/  best-practices/
      <feature>.routes.ts   the lazy route subtree (loadChildren from app.routes)
      pages/                smart screen components (one per route)
      ui/                   feature-local presentational pieces (where present)

  app.config.ts       providers: router, HttpClient+interceptors, providePosts
  app.routes.ts       lazy feature table (loadChildren), named `routes` export
  layout/             route-path constants (RoutePaths)
environments/        ← swapped per flavour via fileReplacements (angular.json)
```

**Boundary rules** (enforced by `src/architecture-invariants.spec.ts`, a static
source-scanning spec — Sheriff/eslint-plugin-boundaries would be the lint-based
equivalent but that would add a dependency this repo doesn't carry):

1. `core/` never imports `features/` or `shared/` — it is the bottom layer.
2. `shared/` never imports `features/` — presentational primitives take inputs
   and emit outputs only.
3. A feature never imports another feature. The one sanctioned cross-feature
   seam is the **posts data-access + domain** (`features/posts/`), which the
   teaching screens consume through `PostsService` / the `PostsApi`/`PostsDb`
   contracts.
4. Screens never import transport concretes: no `HttpClient`, no `PostDTO`, no
   Dexie/DAO, no `PostsApiService`/`PostsDbService`. Two deliberately-localised
   **teaching zones** exist to demonstrate the very thing the rule otherwise
   forbids, and the invariants spec enforces them as the ONLY exceptions:
   - `features/database-handling/pages/demo-cache-wiring.ts` — the cache demo's
     component-scoped DI wiring, and
   - `features/state-management/pages/rxjs-server-state/**` — a self-contained
     HttpClient/RxJS teaching module that builds its own component-scoped
     client so it never touches the app's real pipeline or interceptors.
5. No `enum` anywhere — const-object + literal union (erasable-only TS).

## The data path

One feature, one folder: `features/posts/data-access/` owns everything about
fetching posts, wired with Angular's own DI.

```
UI  (component, OnPush + signals)
      │  await inject(PostsService).getPosts()      ← the ONE seam
      ▼
PostsService                     ← features/posts/data-access: caching policy
   ├──► PostsApi   ('fake' → FakePostsApi · 'live' → PostsApiService)
   │        └── HttpClient → functional interceptors (retry) → REST /posts
   │            returns PostDTO[]      engine error → TYPED exception (thrown)
   └──► PostsDb    ('fake' → FakePostsDb · 'live' → PostsDbService / Dexie)
            write-through cache · on fetch failure: serve cache + notice signal
```

- **Real services, `inject()`, `providedIn: 'root'`.** There is no external
  container to add. Swappable contracts are **abstract classes**
  (`PostsApi`, `PostsDb`) — the class is its own DI token — bound once by
  `providePosts(config)` from `AppConfig.wiring` (fake vs live per environment).
- **HttpClient + functional interceptors** own transport. `retry.interceptor.ts`
  is an `HttpInterceptorFn` — idempotent-only, exponential full-jitter, never
  retries already-typed errors, maps exhausted errors via the shared
  `httpErrorToException`.
- **Typed errors are THROWN and handled per component.** Data access throws
  `NetworkException` / `TimeoutException` / `ServerException` / `AuthException` /
  `AppDatabaseException` (chained via the standard `Error.cause`); the component
  catches, runs `classifyError(e)` → `{kind, severity, message}`, and decides
  the treatment: critical → full-screen `<ui-show-error/>`, warning →
  non-blocking banner. There is **no `Result` envelope and no `Failure` type** —
  one error stage plus one presentation decision.
- **The offline-first fallback lives in the service.** Remote-first,
  write-through cache; on failure a cache hit serves stale posts plus a
  non-blocking `notice` signal, a cache miss re-throws the original typed error,
  and a failing cache read chains an `AppDatabaseException` over the upstream
  error via `Error.cause`.
- **Signals drive the UI.** Components are standalone, `OnPush`, and use
  `signal`/`computed`/`effect` and the `input()`/`output()` signal APIs.

## Key decisions

- **Folders by feature, not layers first.** `features/<feature>/` groups the
  routes, pages, and (where a feature owns data) its data-access/domain. This is
  the shape angular.dev, Nx guidance and the ecosystem converged on; the old
  layer-first `domain/ data/ core/ ui/` tree was a Flutter template ported
  across stacks and is gone.
- **No use-case classes.** A service *is* the application layer in Angular; DI
  provides the testability seam (override `PostsApi` with a fake in tests — see
  `posts.service.spec.ts`).
- **Const-object + literal union instead of `enum`.** The project targets
  Angular's erasable-only TS; enums aren't erasable. `const Foo = {...} as const;
  type Foo = (typeof Foo)[keyof typeof Foo]` gives runtime values + a literal
  union with no syntax that survives compilation.
- **Token-driven design system.** CSS custom properties are the single source
  of truth (`shared/design-system/tokens.css`); dark mode is a `[data-theme]`
  attribute flip driven by the `ThemeService` signal. Components consume
  `var(--…)` tokens, never hard-coded colors.
- **Strict TypeScript.** `strict` + `noUncheckedIndexedAccess` enforced.

## Environments / flavours

Angular environment files (`environments/environment.ts` prod default,
`environment.development.ts`, `environment.staging.ts`) are swapped wholesale by
`fileReplacements` in `angular.json`. Each carries `production`, `name`,
`wiring` (fake/live remote + db), `apiBaseUrl`, and `scenario` (dev failure
injection). `core/config` turns the raw record into a typed `AppConfig`, which
`providePosts(config)` reads to bind the fake-vs-live implementations.

## NgRx peer-dependency

The state-management screens use `@ngrx/store`, `@ngrx/effects`,
`@ngrx/store-devtools`, and `@ngrx/signals`. The latest **stable** NgRx line is
**21.1.1**, whose `peerDependencies` pin `@angular/core ^21`; this project is on
**Angular 22.1**. NgRx 22 exists only as beta/rc (no stable cut as of
2026-08-06), so a teaching artifact shouldn't adopt it yet. The two stacks are
runtime-compatible, so the install is done with `--legacy-peer-deps` to tolerate
the peer mismatch:

- `.docker/Dockerfile.dev`'s `npm ci --legacy-peer-deps` bakes the deps into
  the dev image; one-off `docker compose run … npm i` commands inside the
  container must pass the same flag.
- When `@ngrx/*@22` ships a **stable** release, upgrade, drop the
  `--legacy-peer-deps` flag from Dockerfile.dev, and remove this section.

This is a deliberate, documented workaround — not an oversight.

## Testing posture

The test runner is Vitest via the `@angular/build:unit-test` builder (`ng test`,
runs in jsdom). Specs render the **real** DI/router tree (integration-style
smoke tests — e.g. `app.spec.ts`) plus unit tests for the pure core
(`exceptions`, `classify`, config) and the posts data access
(`posts.service.spec.ts` drives the offline-first matrix against fake
`PostsApi`/`PostsDb` doubles bound through the same abstract-class contracts the
app uses). A global `src/test/setup.ts` polyfills `window.matchMedia` (jsdom
omits it) so `ThemeService` constructs under test.

`src/architecture-invariants.spec.ts` is a static, source-scanning regression
guard (it reads every `.ts` file under `src/` raw, via Vite's
`import.meta.glob('?raw')`, and strips template-literal code samples before
matching real `import` statements). It locks the invariants from the Boundary
rules section: the dead Flutter-style pipeline stays dead; screens reach the
posts data access only through its seam (with the two documented teaching zones
as the sole exceptions); `core/`/`shared/`/`features/` boundaries hold; and no
`enum` is declared anywhere in `src/`.
