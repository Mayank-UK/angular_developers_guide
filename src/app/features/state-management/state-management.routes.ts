import { Routes } from '@angular/router';

/**
 * State-management feature routes — the hub plus its four sub-screens.
 * Lazy-loaded from app.routes.ts via loadChildren; every page lazy-loads its
 * own chunk.
 */
export const STATE_MANAGEMENT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/state-management-view').then((m) => m.StateManagementView),
    title: 'State management',
  },
  {
    path: 'signals',
    loadComponent: () =>
      import('./pages/signals-view').then((m) => m.SignalsView),
    title: 'State management — Signals',
  },
  {
    path: 'ngrx',
    loadComponent: () =>
      import('./pages/ngrx/ngrx-view').then((m) => m.NgrxView),
    title: 'State management — NgRx Store',
  },
  {
    path: 'signal-store',
    loadComponent: () =>
      import('./pages/signal-store/signal-store-view').then((m) => m.SignalStoreView),
    title: 'State management — NgRx SignalStore',
  },
  {
    path: 'rxjs-server-state',
    loadComponent: () =>
      import('./pages/rxjs-server-state/rxjs-server-state-view').then(
        (m) => m.RxjsServerStateView,
      ),
    title: 'State management — RxJS / server state',
  },
];
