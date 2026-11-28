import { Routes } from '@angular/router';

/**
 * UI feature routes — the hub plus its sub-screens. Lazy-loaded from
 * app.routes.ts via loadChildren; every page lazy-loads its own chunk.
 */
export const UI_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/ui-hub').then((m) => m.UiHubView),
    title: 'UI',
  },
  {
    path: 'layout',
    loadComponent: () =>
      import('./pages/layout-structure-view').then((m) => m.LayoutStructureView),
    title: 'Layout and structure',
  },
  {
    path: 'styling/css',
    loadComponent: () => import('./pages/css-view').then((m) => m.CssView),
    title: 'CSS',
  },
  {
    path: 'styling/bootstrap',
    loadComponent: () =>
      import('./pages/bootstrap-view').then((m) => m.BootstrapView),
    title: 'Bootstrap',
  },
  {
    path: 'styling/tailwind',
    loadComponent: () =>
      import('./pages/tailwind-view').then((m) => m.TailwindView),
    title: 'Tailwind',
  },
  {
    path: 'interactive',
    loadComponent: () =>
      import('./pages/interactive/interactive-view').then((m) => m.InteractiveView),
    title: 'Interactive behaviours',
  },
  {
    path: 'responsive',
    loadComponent: () =>
      import('./pages/responsive/responsive-view').then((m) => m.ResponsiveView),
    title: 'Responsive layout',
  },
  {
    path: 'design-system',
    loadComponent: () =>
      import('./pages/design-system-view').then((m) => m.DesignSystemView),
    title: 'Design system',
  },
];
