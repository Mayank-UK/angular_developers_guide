import { Routes } from '@angular/router';

/**
 * Api Handling feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const API_HANDLING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/api-handling-view').then((m) => m.ApiHandlingView),
    title: 'API handling',
  },
];
