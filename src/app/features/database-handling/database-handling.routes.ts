import { Routes } from '@angular/router';

/**
 * Database Handling feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const DATABASE_HANDLING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/database-handling-view').then((m) => m.DatabaseHandlingView),
    title: 'Database handling',
  },
];
