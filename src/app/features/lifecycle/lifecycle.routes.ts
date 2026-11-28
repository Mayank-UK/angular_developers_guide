import { Routes } from '@angular/router';

/**
 * Lifecycle feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const LIFECYCLE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/lifecycle-view').then((m) => m.LifecycleView),
    title: 'Lifecycle',
  },
];
