import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MapEditorComponent } from '../../components/map-editor/map-editor.component';
import { PopulationService } from '../../services/population.service';
import type { MapConfig } from '../../../../../shared/types';

@Component({
  selector: 'app-population-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule, MatFormFieldModule, MatInputModule,
    MatIconModule, MatCardModule, MatProgressSpinnerModule, MatTooltipModule,
    MapEditorComponent,
  ],
  templateUrl: './population-form.component.html',
  styleUrl: './population-form.component.scss',
})
export class PopulationFormComponent {
  protected router = inject(Router);
  private fb = inject(FormBuilder);
  private svc = inject(PopulationService);

  form = this.fb.group({
    name: ['', Validators.required],
    unitCount: [50, [Validators.required, Validators.min(1)]],
    rayCount: [8, [Validators.required, Validators.min(1)]],
    simDuration: [60, [Validators.required, Validators.min(5)]],
    tickRate: [60, [Validators.required, Validators.min(10)]],
    mutationRate: [0.05, [Validators.required, Validators.min(0), Validators.max(1)]],
    reproductionRate: [0.5, [Validators.required, Validators.min(0), Validators.max(1)]],
  });

  layers = signal<number[]>([16, 8]);
  mapConfig: MapConfig | null = null;
  saving = signal(false);
  error = signal('');

  addLayer() { this.layers.update(l => [...l, 8]); }
  removeLayer(i: number) { this.layers.update(l => l.filter((_, idx) => idx !== i)); }
  updateLayer(i: number, val: string) { this.layers.update(l => { const copy = [...l]; copy[i] = parseInt(val); return copy; }); }

  save() {
    if (this.form.invalid) return;
    if (!this.mapConfig?.target) { this.error.set('Please draw a target zone on the map.'); return; }
    this.saving.set(true);
    this.error.set('');
    const { name, unitCount, rayCount, simDuration, tickRate, mutationRate, reproductionRate } = this.form.value;
    this.svc.create({
      name: name!,
      unitCount: unitCount!,
      rayCount: rayCount!,
      simDuration: simDuration!,
      tickRate: tickRate!,
      mutationRate: mutationRate!,
      reproductionRate: reproductionRate!,
      nnConfig: { layers: this.layers() },
      mapConfig: this.mapConfig!,
      fitnessType: 'target',
    }).subscribe({
      next: pop => { this.saving.set(false); this.router.navigate(['/populations', pop.id]); },
      error: e => { this.saving.set(false); this.error.set('Failed to create population: ' + e.message); },
    });
  }
}
