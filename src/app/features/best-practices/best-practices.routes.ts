import { Routes } from '@angular/router';

/**
 * Best Practices feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const BEST_PRACTICES_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/best-practices-view').then((m) => m.BestPracticesView),
    title: 'Best practices',
  },
];
