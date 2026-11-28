import { Routes } from '@angular/router';

/**
 * Navigation feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const NAVIGATION_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/navigation-view').then((m) => m.NavigationView),
    title: 'Navigation and routing',
  },
];
