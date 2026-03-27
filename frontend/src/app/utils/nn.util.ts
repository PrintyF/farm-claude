import type { MapConfig, NNWeights } from '../../../../shared/types';

const RAY_MAX_LENGTH = 400;
const MAX_SPEED = 5;

function relu(x: number): number { return x > 0 ? x : 0; }

function softmax(arr: number[]): number[] {
  const max = Math.max(...arr);
  const exps = arr.map(x => Math.exp(x - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map(e => e / sum);
}

function rectContains(rect: { x: number; y: number; w: number; h: number }, px: number, py: number): boolean {
  return px > rect.x && px < rect.x + rect.w && py > rect.y && py < rect.y + rect.h;
}

function castRay(sx: number, sy: number, angle: number, map: MapConfig): [number, number, number] {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let distBorder = RAY_MAX_LENGTH;
  let distObstacle = RAY_MAX_LENGTH;
  let distTarget = RAY_MAX_LENGTH;

  const steps = 200;
  const stepSize = RAY_MAX_LENGTH / steps;
  for (let s = 1; s <= steps; s++) {
    const t = s * stepSize;
    const rx = sx + dx * t;
    const ry = sy + dy * t;

    if (distBorder === RAY_MAX_LENGTH && (rx <= 0 || rx >= map.width || ry <= 0 || ry >= map.height)) distBorder = t;
    if (distTarget === RAY_MAX_LENGTH && rectContains(map.target, rx, ry)) distTarget = t;
    if (distObstacle === RAY_MAX_LENGTH) {
      for (const obs of map.obstacles) {
        if (rectContains(obs, rx, ry)) { distObstacle = t; break; }
      }
    }
    if (distBorder < RAY_MAX_LENGTH && distTarget < RAY_MAX_LENGTH && distObstacle < RAY_MAX_LENGTH) break;
  }

  return [distBorder / RAY_MAX_LENGTH, distObstacle / RAY_MAX_LENGTH, distTarget / RAY_MAX_LENGTH];
}

export interface RayResult {
  angle: number;
  border: number;
  obstacle: number;
  target: number;
}

export function computeRays(
  x: number, y: number, angle: number,
  rayCount: number, map: MapConfig,
): RayResult[] {
  const rays: RayResult[] = [];
  for (let r = 0; r < rayCount; r++) {
    const rayAngle = angle + (rayCount === 1 ? 0 : (r / (rayCount - 1) - 0.5)) * Math.PI;
    const [border, obstacle, target] = castRay(x, y, rayAngle, map);
    rays.push({ angle: rayAngle, border, obstacle, target });
  }
  return rays;
}

export interface NNActivations {
  /** Activations for each layer: [input, hidden..., output] */
  layerActivations: number[][];
  /** Softmax probabilities for output layer */
  outputProbs: number[];
  /** Winning action index (0-4) */
  action: number;
  /** Ray sensor readings */
  rays: RayResult[];
}

export const ACTION_LABELS = ['← Left', '→ Right', '↑ Accel', '↓ Decel', '— Stay'];

export function computeActivations(
  x: number, y: number, angle: number, speed: number,
  weights: NNWeights, rayCount: number, map: MapConfig,
): NNActivations {
  // Build inputs
  const inputs: number[] = [speed / MAX_SPEED, (angle % (2 * Math.PI)) / (2 * Math.PI)];
  const rays: RayResult[] = [];
  for (let r = 0; r < rayCount; r++) {
    const rayAngle = angle + (rayCount === 1 ? 0 : (r / (rayCount - 1) - 0.5)) * Math.PI;
    const [border, obstacle, target] = castRay(x, y, rayAngle, map);
    inputs.push(border, obstacle, target);
    rays.push({ angle: rayAngle, border, obstacle, target });
  }

  // Forward pass capturing all layer activations
  const layerActivations: number[][] = [inputs];
  let current = inputs;

  for (let l = 0; l < weights.layers.length; l++) {
    const { w, b } = weights.layers[l];
    const outSize = b.length;
    const inSize = current.length;
    const next: number[] = [];
    for (let o = 0; o < outSize; o++) {
      let sum = b[o];
      for (let i = 0; i < inSize; i++) sum += w[o * inSize + i] * current[i];
      next.push(sum);
    }
    current = l < weights.layers.length - 1 ? next.map(relu) : softmax(next);
    layerActivations.push(current);
  }

  let action = 0;
  for (let i = 1; i < current.length; i++) {
    if (current[i] > current[action]) action = i;
  }

  return { layerActivations, outputProbs: current, action, rays };
}
