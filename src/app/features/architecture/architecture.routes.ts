import { Routes } from '@angular/router';

/**
 * Architecture feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const ARCHITECTURE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/architecture-view').then((m) => m.ArchitectureView),
    title: 'Architecture',
  },
];
