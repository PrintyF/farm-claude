import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PopulationService, PopulationWithCount } from '../../services/population.service';

@Component({
  selector: 'app-population-list',
  standalone: true,
  imports: [
    DatePipe,
    MatButtonModule, MatTableModule, MatIconModule,
    MatProgressSpinnerModule, MatCardModule, MatChipsModule, MatTooltipModule,
  ],
  templateUrl: './population-list.component.html',
  styleUrl: './population-list.component.scss',
})
export class PopulationListComponent implements OnInit {
  protected router = inject(Router);
  private svc = inject(PopulationService);

  populations = signal<PopulationWithCount[]>([]);
  loading = signal(true);
  cols = ['name', 'units', 'generations', 'fitness', 'created', 'actions'];

  ngOnInit() {
    this.svc.list().subscribe({ next: data => { this.populations.set(data); this.loading.set(false); }, error: () => this.loading.set(false) });
  }

  open(id: string) { this.router.navigate(['/populations', id]); }

  delete(event: Event, id: string) {
    event.stopPropagation();
    if (!confirm('Delete this population and all its generations?')) return;
    this.svc.delete(id).subscribe(() => this.populations.update(p => p.filter(x => x.id !== id)));
  }
}
