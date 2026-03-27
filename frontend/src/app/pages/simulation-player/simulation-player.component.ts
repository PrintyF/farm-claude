import {
  Component, OnInit, OnDestroy, inject, signal, computed,
  ElementRef, ViewChild,
} from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatCardModule } from '@angular/material/card';
import { MatSelectModule } from '@angular/material/select';
import { MatChipsModule } from '@angular/material/chips';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FormsModule } from '@angular/forms';
import { PopulationService } from '../../services/population.service';
import { GenerationService } from '../../services/generation.service';
import { SimulationPlayerService, PlaybackSpeed } from '../../services/simulation-player.service';
import { UnitInfoPanelComponent } from '../../components/unit-info-panel/unit-info-panel.component';
import { computeRays } from '../../utils/nn.util';
import type { Population, MapConfig, TickUnit, NNWeights } from '../../../../../shared/types';

const UNIT_RADIUS = 6;
const CANVAS_W = 1100;
const CANVAS_H = 680;

@Component({
  selector: 'app-simulation-player',
  standalone: true,
  imports: [
    MatButtonModule, MatIconModule, MatSliderModule, MatProgressSpinnerModule,
    MatCardModule, MatSelectModule, MatChipsModule,
    MatTooltipModule, FormsModule, UnitInfoPanelComponent,
  ],
  templateUrl: './simulation-player.component.html',
  styleUrls: ['./simulation-player.component.scss'],
})
export class SimulationPlayerComponent implements OnInit, OnDestroy {
  @ViewChild('simCanvas') set canvasRef(el: ElementRef<HTMLCanvasElement> | undefined) {
    if (!el) return;
    const canvas = el.nativeElement;
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    this.ctx = canvas.getContext('2d');
    if (this.mapConfig) this.initCamera(this.mapConfig);
    this.player.setFrameCallback(frame => {
      this.draw(frame);
      if (this.selectedUnitIndex !== null) {
        this.panelRef?.onFrame(frame[this.selectedUnitIndex]);
      }
    });
    this.draw(this.player.currentFrame());
  }

  @ViewChild(UnitInfoPanelComponent) panelRef?: UnitInfoPanelComponent;

  protected router = inject(Router);
  private route = inject(ActivatedRoute);
  private popSvc = inject(PopulationService);
  private genSvc = inject(GenerationService);
  protected player = inject(SimulationPlayerService);

  population = signal<Population | null>(null);
  generationNumber = signal<number>(0);
  loading = signal(true);
  selectedSpeed: PlaybackSpeed = 1;
  speeds: PlaybackSpeed[] = [0.5, 1, 2, 5];

  // Camera
  private camX = 0;
  private camY = 0;
  private isPanning = false;
  private hasDragged = false;
  private dragStartMouse = { x: 0, y: 0 };
  private dragStartCam = { x: 0, y: 0 };

  // Unit selection
  selectedUnitIndex: number | null = null;
  unitWeights: NNWeights[] | null = null;
  unitWeightsLoading = false;
  private genId = '';
  private popId = '';

  // Generation navigation
  private allGenIds: string[] = [];
  private currentGenIndex = -1;
  creatingNextGen = false;

  get isFirstGen() { return this.currentGenIndex <= 0; }
  get isLastGen()  { return this.currentGenIndex >= this.allGenIds.length - 1; }

  // Fitness scores indexed by unit
  private fitnessByUnit: number[] = [];

  // Unit colors
  unitColors: string[] = [];

  private mapConfig: MapConfig | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  tickRate = computed(() => this.population()?.tickRate ?? 60);
  currentSec = computed(() => Math.floor(this.player.currentTick() / this.tickRate()));
  totalSec = computed(() => Math.floor(this.player.totalTicks() / this.tickRate()));

  aliveCount = computed(() => this.player.currentFrame().filter(u => u.alive && !u.reached).length);
  reachedCount = computed(() => this.player.currentFrame().filter(u => u.reached).length);
  deadCount = computed(() => this.player.currentFrame().filter(u => !u.alive && !u.reached).length);

  ngOnInit() {
    this.popId = this.route.snapshot.paramMap.get('id')!;
    this.genId = this.route.snapshot.paramMap.get('genId')!;

    this.popSvc.get(this.popId).subscribe(pop => {
      this.population.set(pop);
      this.mapConfig = pop.mapConfig;
      if (this.ctx) this.initCamera(pop.mapConfig);
    });

    this.refreshGenList(() => this.loadReplay());
  }

  private refreshGenList(then?: () => void) {
    this.genSvc.list(this.popId).subscribe(gens => {
      this.allGenIds = gens.map(g => g.id);
      this.currentGenIndex = gens.findIndex(g => g.id === this.genId);
      const gen = gens[this.currentGenIndex];
      if (gen) {
        this.generationNumber.set(gen.generationNumber);
        this.fitnessByUnit = new Array(gen.fitnessScores.length);
        for (const fs of gen.fitnessScores) this.fitnessByUnit[fs.unitIndex] = fs.score;
      }
      then?.();
    });
  }

  private loadReplay() {
    this.loading.set(true);
    this.player.pause();
    this.unitWeights = null;
    this.deselectUnit();
    this.genSvc.getReplay(this.genId).subscribe(blob => {
      this.player.load(blob);
      this.generateColors(blob.ticks[0]?.length ?? 0);
      this.loading.set(false);
    });
  }

  ngOnDestroy() {
    this.player.pause();
    this.player.setFrameCallback(null);
  }

  // ── Playback ──────────────────────────────────────────────────────────────

  togglePlay() {
    if (this.player.isPlaying()) {
      this.player.pause();
    } else {
      this.player.play(this.tickRate());
    }
  }

  onSliderChange(tick: number) {
    this.player.seekTo(tick);
  }

  goBack() {
    this.router.navigate(['/populations', this.popId]);
  }

  goToPrevGen() {
    if (this.isFirstGen) return;
    this.genId = this.allGenIds[this.currentGenIndex - 1];
    this.refreshGenList(() => this.loadReplay());
  }

  goToNextGen() {
    if (!this.isLastGen) {
      this.genId = this.allGenIds[this.currentGenIndex + 1];
      this.refreshGenList(() => this.loadReplay());
      return;
    }
    this.creatingNextGen = true;
    this.genSvc.runNew(this.popId).subscribe(gen => {
      this.creatingNextGen = false;
      this.genId = gen.id;
      this.refreshGenList(() => this.loadReplay());
    });
  }

  // ── Camera ────────────────────────────────────────────────────────────────

  private initCamera(map: MapConfig) {
    this.camX = (CANVAS_W - map.width) / 2;
    this.camY = (CANVAS_H - map.height) / 2;
  }

  resetCamera() {
    if (this.mapConfig) this.initCamera(this.mapConfig);
    this.draw(this.player.currentFrame());
  }

  onCanvasMouseDown(e: MouseEvent) {
    this.isPanning = true;
    this.hasDragged = false;
    this.dragStartMouse = { x: e.clientX, y: e.clientY };
    this.dragStartCam = { x: this.camX, y: this.camY };
  }

  onCanvasMouseMove(e: MouseEvent) {
    if (!this.isPanning) return;
    const dx = e.clientX - this.dragStartMouse.x;
    const dy = e.clientY - this.dragStartMouse.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) this.hasDragged = true;
    this.camX = this.dragStartCam.x + dx;
    this.camY = this.dragStartCam.y + dy;
    this.draw(this.player.currentFrame());
  }

  onCanvasMouseUp(e: MouseEvent) {
    this.isPanning = false;
    if (!this.hasDragged) this.handleCanvasClick(e);
  }

  onCanvasMouseLeave() {
    this.isPanning = false;
  }

  // ── Unit selection ────────────────────────────────────────────────────────

  private handleCanvasClick(e: MouseEvent) {
    const rect = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const worldX = (e.clientX - rect.left) * scaleX - this.camX;
    const worldY = (e.clientY - rect.top) * scaleY - this.camY;

    const frame = this.player.currentFrame();
    const hitRadius = UNIT_RADIUS * 2.5;
    for (let i = 0; i < frame.length; i++) {
      const u = frame[i];
      if (Math.hypot(u.x - worldX, u.y - worldY) <= hitRadius) {
        this.selectUnit(i);
        return;
      }
    }
    this.deselectUnit();
  }

  selectUnit(index: number) {
    this.selectedUnitIndex = index;
    this.panelRef?.reset();

    if (!this.unitWeights) {
      this.unitWeightsLoading = true;
      this.genSvc.getUnitWeights(this.genId).subscribe({
        next: blob => {
          this.unitWeights = blob.weights;
          this.unitWeightsLoading = false;
        },
        error: () => { this.unitWeightsLoading = false; },
      });
    }
  }

  deselectUnit() {
    this.selectedUnitIndex = null;
  }

  get alphaUnitIndex(): number {
    let best = 0;
    for (let i = 1; i < this.fitnessByUnit.length; i++) {
      if ((this.fitnessByUnit[i] ?? 0) > (this.fitnessByUnit[best] ?? 0)) best = i;
    }
    return best;
  }

  get selectedUnitFitness(): number | null {
    if (this.selectedUnitIndex === null) return null;
    return this.fitnessByUnit[this.selectedUnitIndex] ?? null;
  }

  get selectedUnitWeights(): NNWeights | null {
    if (this.selectedUnitIndex === null || !this.unitWeights) return null;
    return this.unitWeights[this.selectedUnitIndex] ?? null;
  }

  // ── Colors ────────────────────────────────────────────────────────────────

  generateColors(count: number) {
    this.unitColors = Array.from({ length: count }, (_, i) =>
      `hsl(${Math.round((i * 360) / count)}, 70%, 55%)`
    );
  }

  randomizeColors() {
    this.unitColors = this.unitColors.map(() =>
      `hsl(${Math.round(Math.random() * 360)}, ${60 + Math.round(Math.random() * 20)}%, ${45 + Math.round(Math.random() * 20)}%)`
    );
    this.draw(this.player.currentFrame());
  }

  // ── Draw ──────────────────────────────────────────────────────────────────

  private draw(frame: TickUnit[]) {
    if (!this.ctx || !this.mapConfig) return;
    const ctx = this.ctx;
    const map = this.mapConfig;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    ctx.save();
    ctx.translate(this.camX, this.camY);

    // Map background
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(0, 0, map.width, map.height);

    // Grid
    const gridStep = 50;
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = 1;
    for (let x = gridStep; x < map.width; x += gridStep) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, map.height); ctx.stroke();
    }
    for (let y = gridStep; y < map.height; y += gridStep) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(map.width, y); ctx.stroke();
    }

    // Target
    ctx.fillStyle = 'rgba(76,175,80,0.25)';
    ctx.fillRect(map.target.x, map.target.y, map.target.w, map.target.h);
    ctx.strokeStyle = '#388e3c';
    ctx.lineWidth = 2;
    ctx.strokeRect(map.target.x, map.target.y, map.target.w, map.target.h);
    ctx.fillStyle = '#388e3c';
    ctx.font = '11px Roboto';
    ctx.fillText('TARGET', map.target.x + 4, map.target.y + 14);

    // Obstacles
    for (const obs of map.obstacles) {
      ctx.fillStyle = '#90a4ae';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
      ctx.strokeStyle = '#546e7a';
      ctx.lineWidth = 1;
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
    }

    // Border
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, map.width - 2, map.height - 2);

    // Rays for selected unit
    if (this.selectedUnitIndex !== null) {
      const su = frame[this.selectedUnitIndex];
      const pop = this.population();
      if (su && pop) {
        const rays = computeRays(su.x, su.y, su.a, pop.rayCount, map);
        const RAY_MAX = 400;
        for (const ray of rays) {
          const dx = Math.cos(ray.angle);
          const dy = Math.sin(ray.angle);
          const endDist = Math.min(ray.border, ray.obstacle, ray.target) * RAY_MAX;
          ctx.beginPath();
          ctx.moveTo(su.x, su.y);
          ctx.lineTo(su.x + dx * endDist, su.y + dy * endDist);
          ctx.strokeStyle = ray.target < 1
            ? 'rgba(76,175,80,0.7)'
            : ray.obstacle < 1
            ? 'rgba(239,83,80,0.7)'
            : 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 1;
          ctx.stroke();
          // Hit dot
          ctx.beginPath();
          ctx.arc(su.x + dx * endDist, su.y + dy * endDist, 2, 0, 2 * Math.PI);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fill();
        }
      }
    }

    // Units
    const alphaIdx = this.alphaUnitIndex;
    for (let i = 0; i < frame.length; i++) {
      const unit = frame[i];
      const isSelected = i === this.selectedUnitIndex;
      const isAlpha = i === alphaIdx;

      // Selection ring
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(unit.x, unit.y, UNIT_RADIUS + 4, 0, 2 * Math.PI);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(unit.x, unit.y, UNIT_RADIUS + 4, 0, 2 * Math.PI);
        ctx.strokeStyle = '#1976d2';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      if (isAlpha) {
        ctx.shadowColor = 'rgba(55, 0, 50, 1)';
        ctx.shadowBlur = 14;
      }
      ctx.beginPath();
      ctx.arc(unit.x, unit.y, UNIT_RADIUS, 0, 2 * Math.PI);
      if (unit.reached) ctx.fillStyle = '#4caf50';
      else if (!unit.alive) ctx.fillStyle = '#ef5350';
      else ctx.fillStyle = this.unitColors[i] ?? '#42a5f5';
      ctx.fill();
      if (isAlpha) {
        ctx.shadowBlur = 5;
        ctx.shadowColor = 'transparent';
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      if (unit.alive && !unit.reached) {
        ctx.beginPath();
        ctx.moveTo(unit.x, unit.y);
        ctx.lineTo(unit.x + Math.cos(unit.a) * UNIT_RADIUS * 1.5, unit.y + Math.sin(unit.a) * UNIT_RADIUS * 1.5);
        ctx.strokeStyle = isSelected ? '#1976d2' : 'rgba(0,0,0,0.5)';
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
