import { Routes } from '@angular/router';

/**
 * Home feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const HOME_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home').then((m) => m.HomeView),
    title: "Angular developer's guide",
  },
];
