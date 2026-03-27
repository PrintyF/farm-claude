import { Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, ViewChild, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FormsModule } from '@angular/forms';
import type { MapConfig, Rect } from '../../../../../shared/types';

type Tool = 'select' | 'obstacle' | 'target';

interface DrawingRect extends Rect {
  type: 'obstacle' | 'target';
}

const CANVAS_W = 800;
const CANVAS_H = 500;

@Component({
  selector: 'app-map-editor',
  standalone: true,
  imports: [MatButtonToggleModule, MatIconModule, MatButtonModule, MatTooltipModule, FormsModule],
  templateUrl: './map-editor.component.html',
  styleUrl: './map-editor.component.scss',
})
export class MapEditorComponent implements OnInit, OnChanges, OnDestroy {
  @Input() initialConfig?: MapConfig;
  @Output() configChange = new EventEmitter<MapConfig>();
  @ViewChild('canvas', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  protected CANVAS_W = CANVAS_W;
  protected CANVAS_H = CANVAS_H;

  activeTool: Tool = 'obstacle';
  private shapes: DrawingRect[] = [];
  private dragStart: { x: number; y: number } | null = null;
  private isDragging = false;
  private previewRect: Rect | null = null;
  selectedIndex: number | null = null;

  private ctx!: CanvasRenderingContext2D;
  private keyHandler = (e: KeyboardEvent) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedIndex !== null) {
      this.shapes.splice(this.selectedIndex, 1);
      this.selectedIndex = null;
      this.emit();
      this.draw();
    }
  };

  ngOnInit() {
    this.ctx = this.canvasRef.nativeElement.getContext('2d')!;
    window.addEventListener('keydown', this.keyHandler);
    this.draw();
  }

  ngOnChanges() {
    if (this.initialConfig && this.shapes.length === 0) {
      this.shapes = [
        ...this.initialConfig.obstacles.map(r => ({ ...r, type: 'obstacle' as const })),
        ...(this.initialConfig.target ? [{ ...this.initialConfig.target, type: 'target' as const }] : []),
      ];
      this.draw();
    }
  }

  ngOnDestroy() { window.removeEventListener('keydown', this.keyHandler); }

  private canvasPos(e: MouseEvent): { x: number; y: number } {
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (CANVAS_W / rect.width),
      y: (e.clientY - rect.top) * (CANVAS_H / rect.height),
    };
  }

  onMouseDown(e: MouseEvent) {
    const pos = this.canvasPos(e);
    if (this.activeTool === 'select') {
      this.selectedIndex = null;
      for (let i = this.shapes.length - 1; i >= 0; i--) {
        const s = this.shapes[i];
        if (pos.x >= s.x && pos.x <= s.x + s.w && pos.y >= s.y && pos.y <= s.y + s.h) {
          this.selectedIndex = i;
          break;
        }
      }
      this.draw();
      return;
    }
    this.dragStart = pos;
    this.isDragging = true;
  }

  onMouseMove(e: MouseEvent) {
    if (!this.isDragging || !this.dragStart) return;
    const pos = this.canvasPos(e);
    this.previewRect = {
      x: Math.min(pos.x, this.dragStart.x),
      y: Math.min(pos.y, this.dragStart.y),
      w: Math.abs(pos.x - this.dragStart.x),
      h: Math.abs(pos.y - this.dragStart.y),
    };
    this.draw();
  }

  onMouseUp(e: MouseEvent) {
    if (!this.isDragging || !this.dragStart || !this.previewRect) {
      this.isDragging = false;
      return;
    }
    if (this.previewRect.w > 5 && this.previewRect.h > 5) {
      const type = this.activeTool as 'obstacle' | 'target';
      if (type === 'target') {
        // Only one target
        const idx = this.shapes.findIndex(s => s.type === 'target');
        if (idx !== -1) this.shapes.splice(idx, 1);
      }
      this.shapes.push({ ...this.previewRect, type });
      this.emit();
    }
    this.isDragging = false;
    this.previewRect = null;
    this.draw();
  }

  clearAll() {
    this.shapes = [];
    this.selectedIndex = null;
    this.previewRect = null;
    this.emit();
    this.draw();
  }

  private draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Background
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Border
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, CANVAS_W, CANVAS_H);

    // Shapes
    for (let i = 0; i < this.shapes.length; i++) {
      const s = this.shapes[i];
      if (s.type === 'obstacle') {
        ctx.fillStyle = i === this.selectedIndex ? '#78909c' : '#90a4ae';
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.strokeStyle = '#546e7a';
        ctx.lineWidth = 1;
        ctx.strokeRect(s.x, s.y, s.w, s.h);
      } else {
        ctx.fillStyle = i === this.selectedIndex ? 'rgba(76,175,80,0.5)' : 'rgba(76,175,80,0.3)';
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.strokeStyle = '#388e3c';
        ctx.lineWidth = 2;
        ctx.strokeRect(s.x, s.y, s.w, s.h);
        ctx.fillStyle = '#388e3c';
        ctx.font = '12px Roboto';
        ctx.fillText('TARGET', s.x + 4, s.y + 14);
      }
    }

    // Preview
    if (this.previewRect && this.activeTool !== 'select') {
      ctx.strokeStyle = this.activeTool === 'target' ? '#4caf50' : '#607d8b';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(this.previewRect.x, this.previewRect.y, this.previewRect.w, this.previewRect.h);
      ctx.setLineDash([]);
    }
  }

  private emit() {
    const obstacles = this.shapes.filter(s => s.type === 'obstacle').map(({ x, y, w, h }) => ({ x, y, w, h }));
    const targetShape = this.shapes.find(s => s.type === 'target');
    const target = targetShape ? { x: targetShape.x, y: targetShape.y, w: targetShape.w, h: targetShape.h } : { x: 600, y: 200, w: 80, h: 80 };
    this.configChange.emit({ width: CANVAS_W, height: CANVAS_H, obstacles, target });
  }
}
