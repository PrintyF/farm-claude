import {
  Component, Input, OnChanges, ViewChild, ElementRef, AfterViewInit,
} from '@angular/core';
import type { GenerationMeta } from '../../../../../shared/types';

const W = 800;
const H = 220;
const PAD = { top: 20, right: 24, bottom: 36, left: 48 };

@Component({
  selector: 'app-fitness-chart',
  standalone: true,
  template: `<canvas #canvas [width]="W" [height]="H" class="chart-canvas"></canvas>`,
  styles: [`:host { display: block } .chart-canvas { width: 100%; height: auto; display: block }`],
})
export class FitnessChartComponent implements AfterViewInit, OnChanges {
  @Input() generations: GenerationMeta[] = [];

  @ViewChild('canvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  protected W = W;
  protected H = H;

  private ctx!: CanvasRenderingContext2D;

  ngAfterViewInit() {
    this.ctx = this.canvasRef.nativeElement.getContext('2d')!;
    this.draw();
  }

  ngOnChanges() {
    if (this.ctx) this.draw();
  }

  private draw() {
    const ctx = this.ctx;
    const gens = this.generations;
    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;

    ctx.clearRect(0, 0, W, H);

    // Background
    ctx.fillStyle = '#fafafa';
    ctx.fillRect(0, 0, W, H);

    if (gens.length === 0) {
      ctx.fillStyle = '#999';
      ctx.font = '13px Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No generations yet', W / 2, H / 2);
      ctx.textAlign = 'left';
      return;
    }

    const best = gens.map(g => g.fitnessScores?.length
      ? Math.max(...g.fitnessScores.map(s => s.score)) : 0);
    const avg = gens.map(g => g.fitnessScores?.length
      ? g.fitnessScores.reduce((a, b) => a + b.score, 0) / g.fitnessScores.length : 0);

    const maxY = Math.max(...best, 0.01);
    const yScale = (v: number) => PAD.top + plotH - (v / maxY) * plotH;
    const xScale = (i: number) => PAD.left + (gens.length === 1 ? plotW / 2 : i / (gens.length - 1) * plotW);

    // Grid lines + Y labels
    const ticks = 5;
    ctx.font = '11px Roboto, sans-serif';
    ctx.fillStyle = '#999';
    ctx.textAlign = 'right';
    for (let t = 0; t <= ticks; t++) {
      const v = (t / ticks) * maxY;
      const y = yScale(v);
      ctx.strokeStyle = 'rgba(0,0,0,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(PAD.left + plotW, y);
      ctx.stroke();
      ctx.fillText(v.toFixed(2), PAD.left - 6, y + 4);
    }
    ctx.textAlign = 'left';

    // X axis labels (skip if too many)
    ctx.fillStyle = '#999';
    ctx.font = '11px Roboto, sans-serif';
    ctx.textAlign = 'center';
    const step = Math.max(1, Math.ceil(gens.length / 20));
    for (let i = 0; i < gens.length; i += step) {
      ctx.fillText(String(gens[i].generationNumber), xScale(i), PAD.top + plotH + 18);
    }
    ctx.textAlign = 'left';

    // Axis lines
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left, PAD.top);
    ctx.lineTo(PAD.left, PAD.top + plotH);
    ctx.lineTo(PAD.left + plotW, PAD.top + plotH);
    ctx.stroke();

    // Avg line
    this.drawLine(ctx, avg, xScale, yScale, 'rgba(100,160,255,0.7)', 1.5);

    // Best line
    this.drawLine(ctx, best, xScale, yScale, '#1976d2', 2);

    // Dots on last point
    this.drawDot(ctx, xScale(gens.length - 1), yScale(best[gens.length - 1]), '#1976d2');
    this.drawDot(ctx, xScale(gens.length - 1), yScale(avg[gens.length - 1]), 'rgba(100,160,255,0.9)');

    // Legend
    const lx = PAD.left + plotW - 100;
    const ly = PAD.top + 6;
    ctx.fillStyle = '#1976d2';
    ctx.fillRect(lx, ly, 16, 2.5);
    ctx.fillStyle = '#444';
    ctx.font = '11px Roboto, sans-serif';
    ctx.fillText('Best', lx + 20, ly + 4);
    ctx.fillStyle = 'rgba(100,160,255,0.9)';
    ctx.fillRect(lx, ly + 14, 16, 2.5);
    ctx.fillStyle = '#444';
    ctx.fillText('Avg', lx + 20, ly + 18);
  }

  private drawLine(
    ctx: CanvasRenderingContext2D,
    values: number[],
    xScale: (i: number) => number,
    yScale: (v: number) => number,
    color: string,
    width: number,
  ) {
    if (values.length === 0) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(values[0]));
    for (let i = 1; i < values.length; i++) {
      ctx.lineTo(xScale(i), yScale(values[i]));
    }
    ctx.stroke();
  }

  private drawDot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }
}
