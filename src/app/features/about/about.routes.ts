import { Routes } from '@angular/router';

/**
 * About feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const ABOUT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/about-view').then((m) => m.AboutView),
    title: 'About',
  },
];
