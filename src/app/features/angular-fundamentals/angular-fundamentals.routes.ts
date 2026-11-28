import { Routes } from '@angular/router';

/**
 * Angular Fundamentals feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const ANGULAR_FUNDAMENTALS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/angular-fundamentals-view').then((m) => m.AngularFundamentalsView),
    title: 'Angular fundamentals',
  },
];
