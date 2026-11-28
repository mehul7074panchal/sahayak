import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./shell/kiosk-shell').then(m => m.KioskShell) },
  { path: 'operator', loadComponent: () => import('./operator/operator-placeholder').then(m => m.OperatorPlaceholder) },
  { path: '**', redirectTo: '' },
];
