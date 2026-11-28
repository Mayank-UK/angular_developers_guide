import { Routes } from '@angular/router';

/**
 * Debugging feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const DEBUGGING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/debugging-view').then((m) => m.DebuggingView),
    title: 'Debugging',
  },
];
