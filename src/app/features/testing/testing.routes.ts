import { Routes } from '@angular/router';

/**
 * Testing feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const TESTING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/testing-view').then((m) => m.TestingView),
    title: 'Testing',
  },
];
