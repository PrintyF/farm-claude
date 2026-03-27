import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/population-list/population-list.component').then(m => m.PopulationListComponent) },
  { path: 'populations/new', loadComponent: () => import('./pages/population-form/population-form.component').then(m => m.PopulationFormComponent) },
  { path: 'populations/:id', loadComponent: () => import('./pages/population-detail/population-detail.component').then(m => m.PopulationDetailComponent) },
  { path: 'populations/:id/play/:genId', loadComponent: () => import('./pages/simulation-player/simulation-player.component').then(m => m.SimulationPlayerComponent) },
  { path: '**', redirectTo: '' },
];
