import { Routes } from '@angular/router';

/**
 * Route table — one lazy feature per route subtree. Each entry points at the
 * feature's own routes file (`features/<feature>/<feature>.routes.ts`) via
 * `loadChildren`, so the initial bundle ships only the shell; every feature
 * chunk (and each page chunk inside a hub feature) loads on demand — the
 * standard Angular lazy-loading shape.
 *
 * Each route carries a `title` (consumed by the router's TitleStrategy) so the
 * header label and document title stay in sync.
 */
export const routes: Routes = [
  {
    path: '',
    loadChildren: () =>
      import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
  },
  {
    path: 'about',
    loadChildren: () =>
      import('./features/about/about.routes').then((m) => m.ABOUT_ROUTES),
  },

  // Fundamentals
  {
    path: 'angular-fundamentals',
    loadChildren: () =>
      import('./features/angular-fundamentals/angular-fundamentals.routes').then(
        (m) => m.ANGULAR_FUNDAMENTALS_ROUTES,
      ),
  },
  {
    path: 'typescript-javascript-fundamentals',
    loadChildren: () =>
      import('./features/ts-js-fundamentals/ts-js-fundamentals.routes').then(
        (m) => m.TS_JS_FUNDAMENTALS_ROUTES,
      ),
  },

  // UI hub + sub-screens
  {
    path: 'ui',
    loadChildren: () =>
      import('./features/ui/ui.routes').then((m) => m.UI_ROUTES),
  },

  // Lifecycle + navigation
  {
    path: 'lifecycle',
    loadChildren: () =>
      import('./features/lifecycle/lifecycle.routes').then(
        (m) => m.LIFECYCLE_ROUTES,
      ),
  },
  {
    path: 'navigation-routing',
    loadChildren: () =>
      import('./features/navigation/navigation.routes').then(
        (m) => m.NAVIGATION_ROUTES,
      ),
  },

  // State management hub + sub-screens
  {
    path: 'state-management',
    loadChildren: () =>
      import('./features/state-management/state-management.routes').then(
        (m) => m.STATE_MANAGEMENT_ROUTES,
      ),
  },

  // Data + error + engineering
  {
    path: 'api-handling',
    loadChildren: () =>
      import('./features/api-handling/api-handling.routes').then(
        (m) => m.API_HANDLING_ROUTES,
      ),
  },
  {
    path: 'database-handling',
    loadChildren: () =>
      import('./features/database-handling/database-handling.routes').then(
        (m) => m.DATABASE_HANDLING_ROUTES,
      ),
  },
  {
    path: 'exception-handling',
    loadChildren: () =>
      import('./features/exception-handling/exception-handling.routes').then(
        (m) => m.EXCEPTION_HANDLING_ROUTES,
      ),
  },
  {
    path: 'dependency-management',
    loadChildren: () =>
      import('./features/dependency-management/dependency-management.routes').then(
        (m) => m.DEPENDENCY_MANAGEMENT_ROUTES,
      ),
  },
  {
    path: 'architecture',
    loadChildren: () =>
      import('./features/architecture/architecture.routes').then(
        (m) => m.ARCHITECTURE_ROUTES,
      ),
  },
  {
    path: 'testing',
    loadChildren: () =>
      import('./features/testing/testing.routes').then((m) => m.TESTING_ROUTES),
  },
  {
    path: 'debugging',
    loadChildren: () =>
      import('./features/debugging/debugging.routes').then((m) => m.DEBUGGING_ROUTES),
  },
  {
    path: 'environments',
    loadChildren: () =>
      import('./features/environments/environments.routes').then(
        (m) => m.ENVIRONMENTS_ROUTES,
      ),
  },
  {
    path: 'best-practices',
    loadChildren: () =>
      import('./features/best-practices/best-practices.routes').then(
        (m) => m.BEST_PRACTICES_ROUTES,
      ),
  },

  // Unknown routes -> home.
  { path: '**', redirectTo: '' },
];
