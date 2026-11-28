import { Routes } from '@angular/router';

/**
 * Exception Handling feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const EXCEPTION_HANDLING_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/exception-handling-view').then((m) => m.ExceptionHandlingView),
    title: 'Exception handling',
  },
];
