import { Routes } from '@angular/router';

/**
 * Ts Js Fundamentals feature routes — lazy-loaded from app.routes.ts via
 * loadChildren, so the screen's chunk never ships in the initial bundle.
 */
export const TS_JS_FUNDAMENTALS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/ts-js-fundamentals-view').then((m) => m.TsJsFundamentalsView),
    title: 'TypeScript / JavaScript fundamentals',
  },
];
