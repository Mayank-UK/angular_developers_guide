import { Routes } from '@angular/router';

/**
 * Dependency Management feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const DEPENDENCY_MANAGEMENT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/dependency-management-view').then((m) => m.DependencyManagementView),
    title: 'Dependency management',
  },
];
