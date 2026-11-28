import { Routes } from '@angular/router';

/**
 * Environments feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const ENVIRONMENTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/environments-view').then((m) => m.EnvironmentsView),
    title: 'Environments / Flavours',
  },
];
