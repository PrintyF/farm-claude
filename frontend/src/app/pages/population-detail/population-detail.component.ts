import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatChipsModule } from '@angular/material/chips';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PopulationService } from '../../services/population.service';
import { GenerationService } from '../../services/generation.service';
import { FitnessChartComponent } from '../../components/fitness-chart/fitness-chart.component';
import type { Population, GenerationMeta } from '../../../../../shared/types';

@Component({
  selector: 'app-population-detail',
  standalone: true,
  imports: [
    DatePipe, DecimalPipe,
    MatButtonModule, MatCardModule, MatIconModule,
    MatTableModule, MatProgressSpinnerModule, MatChipsModule, MatDividerModule, MatTooltipModule,
    FitnessChartComponent,
  ],
  templateUrl: './population-detail.component.html',
  styleUrl: './population-detail.component.scss',
})
export class PopulationDetailComponent implements OnInit {
  protected router = inject(Router);
  private route = inject(ActivatedRoute);
  private popSvc = inject(PopulationService);
  private genSvc = inject(GenerationService);

  population = signal<Population | null>(null);
  generations = signal<GenerationMeta[]>([]);
  loadingPop = signal(true);
  loadingGens = signal(true);
  runningGen = signal(false);
  batchProgress = signal<{ done: number; total: number } | null>(null);
  genCols = ['gen', 'best', 'avg', 'created', 'actions'];

  get busy() { return this.runningGen() || this.batchProgress() !== null; }

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.popSvc.get(id).subscribe({ next: p => { this.population.set(p); this.loadingPop.set(false); } });
    this.genSvc.list(id).subscribe({ next: g => { this.generations.set(g); this.loadingGens.set(false); } });
  }

  runGeneration() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.runningGen.set(true);
    this.genSvc.runNew(id).subscribe({
      next: g => { this.generations.update(gens => [...gens, g]); this.runningGen.set(false); },
      error: () => this.runningGen.set(false),
    });
  }

  runBatch(count: number) {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.batchProgress.set({ done: 0, total: count });
    const runNext = (remaining: number) => {
      if (remaining === 0) { this.batchProgress.set(null); return; }
      this.genSvc.runNew(id).subscribe({
        next: g => {
          this.generations.update(gens => [...gens, g]);
          this.batchProgress.update(p => p ? { ...p, done: p.done + 1 } : null);
          runNext(remaining - 1);
        },
        error: () => this.batchProgress.set(null),
      });
    };
    runNext(count);
  }

  play(genId: string) {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.router.navigate(['/populations', id, 'play', genId]);
  }

  bestFitness(g: GenerationMeta): number {
    if (!g.fitnessScores?.length) return 0;
    return Math.max(...g.fitnessScores.map(s => s.score));
  }

  avgFitness(g: GenerationMeta): number {
    if (!g.fitnessScores?.length) return 0;
    return g.fitnessScores.reduce((a, b) => a + b.score, 0) / g.fitnessScores.length;
  }
}
