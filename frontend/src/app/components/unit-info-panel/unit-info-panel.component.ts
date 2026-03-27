import {
  Component, Input, ViewChild, ElementRef, ChangeDetectionStrategy,
  ChangeDetectorRef, inject, Output, EventEmitter,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import type { TickUnit, NNWeights, Population } from '../../../../../shared/types';
import { computeActivations, ACTION_LABELS, type NNActivations } from '../../utils/nn.util';

const NN_W = 400;
const NN_H = 320;

@Component({
  selector: 'app-unit-info-panel',
  standalone: true,
  imports: [DecimalPipe, MatIconModule, MatButtonModule],
  templateUrl: './unit-info-panel.component.html',
  styleUrls: ['./unit-info-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitInfoPanelComponent {
  private cd = inject(ChangeDetectorRef);

  @Input() unitIndex: number | null = null;
  @Input() fitnessScore: number | null = null;
  @Input() population: Population | null = null;
  @Input() weights: NNWeights | null = null;
  @Input() weightsLoading = false;

  @Output() closed = new EventEmitter<void>();

  @ViewChild('nnCanvas') set nnCanvasRef(el: ElementRef<HTMLCanvasElement> | undefined) {
    if (!el) return;
    el.nativeElement.width = NN_W;
    el.nativeElement.height = NN_H;
    this.nnCtx = el.nativeElement.getContext('2d');
    if (this.lastActivations) this.drawNNCanvas(this.lastActivations);
  }

  unit: TickUnit | null = null;
  activations: NNActivations | null = null;
  readonly actionLabels = ACTION_LABELS;

  private nnCtx: CanvasRenderingContext2D | null = null;
  private lastActivations: NNActivations | null = null;
  private frameCount = 0;

  /** Called every tick from the simulation player's frame callback */
  onFrame(unit: TickUnit) {
    this.unit = unit;
    if (this.weights && this.population) {
      const act = computeActivations(
        unit.x, unit.y, unit.a, unit.s,
        this.weights, this.population.rayCount, this.population.mapConfig,
      );
      this.lastActivations = act;
      this.drawNNCanvas(act);
      // Update info tab at ~10fps to avoid thrashing CD
      if (this.frameCount % 6 === 0) {
        this.activations = act;
        this.cd.detectChanges();
      }
    } else if (this.frameCount % 6 === 0) {
      this.cd.detectChanges();
    }
    this.frameCount++;
  }

  /** Call when a new unit is selected (resets state) */
  reset() {
    this.unit = null;
    this.activations = null;
    this.lastActivations = null;
    this.frameCount = 0;
    this.clearNNCanvas();
    this.cd.detectChanges();
  }

  private clearNNCanvas() {
    if (!this.nnCtx) return;
    this.nnCtx.fillStyle = '#0d1117';
    this.nnCtx.fillRect(0, 0, NN_W, NN_H);
  }

  private drawNNCanvas(act: NNActivations) {
    if (!this.nnCtx) return;
    const ctx = this.nnCtx;
    const w = NN_W;
    const h = NN_H;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, w, h);

    if (!this.weights) return;

    const layerSizes = act.layerActivations.map(l => l.length);
    const numLayers = layerSizes.length;
    const padX = 40;
    const padY = 20;
    const layerX = (l: number) => padX + (l / (numLayers - 1)) * (w - 2 * padX);
    const nodeY = (n: number, total: number) => {
      if (total === 1) return h / 2;
      return padY + (n / (total - 1)) * (h - 2 * padY);
    };
    const nodeR = (layerIdx: number) => Math.min(7, Math.max(3, (h - 2 * padY) / (layerSizes[layerIdx] * 2.8)));

    // Draw edges (only between adjacent layers)
    for (let l = 0; l < numLayers - 1; l++) {
      const layer = this.weights.layers[l];
      const inSize = layerSizes[l];
      const outSize = layerSizes[l + 1];
      const x1 = layerX(l);
      const x2 = layerX(l + 1);

      for (let o = 0; o < outSize; o++) {
        const y2 = nodeY(o, outSize);
        for (let i = 0; i < inSize; i++) {
          const wVal = layer.w[o * inSize + i];
          const opacity = Math.min(Math.abs(wVal) * 0.6, 0.55);
          if (opacity < 0.05) continue;
          ctx.strokeStyle = wVal > 0
            ? `rgba(80, 200, 120, ${opacity})`
            : `rgba(220, 80, 80, ${opacity})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(x1, nodeY(i, inSize));
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }

    // Draw nodes
    for (let l = 0; l < numLayers; l++) {
      const activs = act.layerActivations[l];
      const x = layerX(l);
      const r = nodeR(l);
      const isOutput = l === numLayers - 1;

      for (let n = 0; n < activs.length; n++) {
        const y = nodeY(n, activs.length);
        const v = Math.max(0, Math.min(1, activs[n]));
        const bright = Math.round(v * 255);

        ctx.beginPath();
        ctx.arc(x, y, r, 0, 2 * Math.PI);

        if (isOutput) {
          const isWinner = n === act.action;
          ctx.fillStyle = isWinner ? '#ffeb3b' : `rgb(${bright}, ${Math.round(bright * 0.6)}, ${Math.round(bright * 0.3)})`;
          ctx.fill();
          ctx.strokeStyle = isWinner ? '#fff' : 'rgba(255,255,255,0.2)';
          ctx.lineWidth = isWinner ? 1.5 : 0.5;
          ctx.stroke();

          // Label
          ctx.fillStyle = isWinner ? '#ffeb3b' : 'rgba(255,255,255,0.5)';
          ctx.font = `${isWinner ? 'bold ' : ''}10px monospace`;
          ctx.fillText(ACTION_LABELS[n], x + r + 4, y + 3);
        } else {
          ctx.fillStyle = `rgb(${Math.round(bright * 0.3)}, ${Math.round(bright * 0.7)}, ${bright})`;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.15)';
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
    }

    // Layer labels
    const labels = ['Input', ...this.weights.layers.slice(0, -1).map((_, i) => `H${i + 1}`), 'Output'];
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (let l = 0; l < numLayers; l++) {
      ctx.fillText(`${labels[l]} (${layerSizes[l]})`, layerX(l), h - 4);
    }
    ctx.textAlign = 'left';
  }
}
