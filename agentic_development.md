- DIRECTION (developer, 2026-11-28 — SUPERSEDES the "architecture similar to react_developers_guide / use cases, repositories, repositoriesImpl…" instructions below): follow ~/Downloads/clean_architecture_dir_structure.md §A4 — folders-by-feature (core/ singletons + shared/ + features/<feature>/{data-access,domain,ui,pages,routes}, or Nx libs by scope+type), standalone components + signals, HttpClient + functional interceptors, DI via inject(); NO hand-rolled container, NO use-case classes, NO Result/Failure type. Audit + evidence: ~/Downloads/developer_guides_architecture_audit.md.
- Project requirements
  - I want to implement an angular project /Development/personal/angular/angular_developers_guide following the code architecture similar to Development/personal/react/react_developers_guide, separating ui, domain, data layer, error handling, state management, etc
  - I will add my requirements to this file marked as "⏳" and as you keep finishing them, you can replace "⏳" with "✅"

- Generic instructions:
  - You have to build UI using the design system implemented in the application
  - You have to follow the proper architecture that is followed in the application, for example, having use cases, repositories, repositoriesImpl, remote, DTOs, local, DAOs, exception handling, and so on
  - You have to check if existing components can be reused instead of creating new ones. If a component is to be used in a single file, then better to make it a function inside that view. If a component is to be used in multiple files, then create it inside the global ui/components
  - If feeling confused about how to do things, you are free to check how it's done in other parts of this app; the goal is to maintain consistency throughout the app
  - Before proceeding to the next task, calculate if continuing the next task in this chat will be more token efficient or continuing in new chat, and recommend me when its better to move to new chat
  - Please follow best practices of angular while building this project

# AI defined section:

## Current state
- Angular 22 teaching app — folders by feature (§A4): src/app/core (singletons: config + APP_CONFIG token,
  typed-error vocabulary http-error/classify, functional retry interceptor, ScenarioService failure injection,
  analytics beacons) · src/app/shared (components + design-system tokens/ThemeService) ·
  src/app/features/<feature>/{pages,ui,<feature>.routes.ts} (17 lazy feature subtrees via loadChildren) ·
  src/app/features/posts/{domain,data-access} (the one sanctioned cross-feature seam). Standalone + OnPush +
  signals everywhere. Environments stay at src/environments (fileReplacements).
- Data path: features/posts/data-access — PostsService (providedIn 'root'; remote-first + write-through Dexie
  cache + offline-first fallback + notice signal) behind PostsApi/PostsDb abstract-class contracts, bound by
  providePosts(config) from AppConfig.wiring (fake vs live). Typed errors THROWN (standard Error.cause chains),
  caught per component via classifyError → severity-driven render. NO Result/Failure/use-case/repository-impl —
  the old Flutter-family pipeline exists only as clearly-framed contrast exhibits.
- Read ARCHITECTURE.md (layout, boundary rules, data path, testing posture) before touching code.
- Docker-only tooling: NO node_modules on host — ALL build/test/serve run in Docker; do NOT run npm/ng on the host.
  - dev (HMR, :4200): `docker compose -f .docker/docker-compose.dev.yml up`
  - one-off cmds: `docker compose -f .docker/docker-compose.dev.yml run --rm app <cmd>` (e.g. npm test, npm run build)
  - prod (nginx, loopback :8080): `docker build -f .docker/Dockerfile.prod -t ghcr.io/mayank-uk/angular-guide-web:ci .`
    then `docker compose -f .docker/docker-compose.prod.yml -f .docker/docker-compose.ci.yml up -d --wait` (see README)
- CRITICAL install gotcha: every `npm ci` REQUIRES `--legacy-peer-deps` (NgRx 21 peer-pins @angular/core ^21 vs
  Angular 22; plain npm ci dies with ERESOLVE). Already in Dockerfile.dev + Dockerfile.prod + ci.yml.
- `ng test` (vitest, @angular/build:unit-test) runs and EXITS in non-TTY; watch variant = `npm run test:watch`.
  Suite: 72 tests / 13 spec files (incl. posts.service.spec offline-first matrix + classify.spec + invariants).
- Verifier: `npm test` + `npm run build` in Docker. NO lint script exists (prettier only, no eslint) — boundary
  enforcement is src/architecture-invariants.spec.ts: dead pipeline stays dead; screens reach posts data-access
  only via PostsService/getWiring/Post/contracts; core never imports features/shared; shared never imports
  features; features never import other features (posts data-access/domain excepted); no enum. Teaching zones:
  features/database-handling/pages/demo-cache-wiring.ts + features/state-management/pages/rxjs-server-state/**.
- REUSE: shared/components (section-wrapper, text-block, code-block, example, content-group-wrapper, link-card,
  show-error, theme-toggle, hub-view, placeholder) + shared/design-system tokens.css (var(--…)) + ThemeService;
  RoutePaths at src/app/layout/route-paths.ts. Conventions: const-object + literal union, NEVER enum; kebab-case
  files; inject() as field initialisers; match surrounding style.
- CI/CD contracts unchanged (image ghcr.io/mayank-uk/angular-guide-web, adg_web_<color>, adg_frontend network,
  angulardevelopersguide.mayankcodeworks.com; e2e standalone Playwright vs booted stack; release-scp shape).
- Analytics/Faro carriers unchanged (src/environments/analytics.ts tokens + Dockerfile sed + UMAMI_*/FARO_* vars).
- History (one-time setup, screens, CI/CD, analytics/faro, 2026-11-28 folders-by-feature restructure) → devlog.md.

## Active tasks
- ⏳ First production deploy needs the VM dirs + caddy snippet `adg.caddy` from the infra repo (family-standard, per spec).
- ⏳ If lint tooling is ever introduced, prefer Sheriff (@softarc/sheriff) or eslint-plugin-boundaries to encode the
  invariants spec's boundary rules in lint; deliberately NOT added now (no-new-dependencies constraint).
- ⏳ 2026-11-28 follow-ups found during restructure (non-blocking): testing screen's spec counts are hardcoded
  (update when the suite changes); react sibling audit/fixes remain per ~/Downloads/developer_guides_architecture_audit.md.
