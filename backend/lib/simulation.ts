import type { MapConfig, NNConfig, NNWeights, TickUnit, TickBlob, FitnessScore, UnitWeightsBlob } from '../../shared/types';
import { randomWeights, forward, reproduce } from './nn';
import { deflateSync } from 'zlib';

const NN_OUTPUT_SIZE = 5; // turn_left, turn_right, accelerate, decelerate, nothing
const MAX_SPEED = 5;
const TURN_SPEED = 0.08; // radians per tick
const ACCEL = 0.3;
const UNIT_RADIUS = 6;
const RAY_MAX_LENGTH = 400;
const EXPLORE_CELL = 40; // px per grid cell for exploration tracking

// Fitness weights (must sum to 1)
const W_DISTANCE = 0.5;  // proximity to / reaching target
const W_SPEED = 0.3;     // reward for reaching the goal quickly
const W_SURVIVAL = 0.1;  // reward for staying alive longer
const W_EXPLORE = 0.1;   // reward for covering more ground

// NN output indices
const OUT_TURN_LEFT = 0;
const OUT_TURN_RIGHT = 1;
const OUT_ACCELERATE = 2;
const OUT_DECELERATE = 3;
// OUT_NOTHING = 4

interface UnitState {
  x: number;
  y: number;
  angle: number;
  speed: number;
  alive: boolean;
  reached: boolean;
  weights: NNWeights;
  minDistToTarget: number;
  survivedTicks: number;
  tickReached: number;   // -1 if never reached
  visitedCells: Set<number>;
}

function rectContains(rect: { x: number; y: number; w: number; h: number }, px: number, py: number, r = 0): boolean {
  return px + r > rect.x && px - r < rect.x + rect.w &&
    py + r > rect.y && py - r < rect.y + rect.h;
}

function rectOverlap(
  rect: { x: number; y: number; w: number; h: number },
  cx: number, cy: number, r: number
): boolean {
  const nearX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const nearY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nearX;
  const dy = cy - nearY;
  return dx * dx + dy * dy <= r * r;
}

/** Cast a single ray, returns [distBorder, distObstacle, distTarget] normalized to [0,1] */
function castRay(
  sx: number, sy: number, angle: number, map: MapConfig
): [number, number, number] {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let distBorder = RAY_MAX_LENGTH;
  let distObstacle = RAY_MAX_LENGTH;
  let distTarget = RAY_MAX_LENGTH;

  // Step along the ray
  const steps = 200;
  const stepSize = RAY_MAX_LENGTH / steps;
  for (let s = 1; s <= steps; s++) {
    const t = s * stepSize;
    const rx = sx + dx * t;
    const ry = sy + dy * t;

    // Border check
    if (distBorder === RAY_MAX_LENGTH && (rx <= 0 || rx >= map.width || ry <= 0 || ry >= map.height)) {
      distBorder = t;
    }

    // Target check
    if (distTarget === RAY_MAX_LENGTH && rectContains(map.target, rx, ry)) {
      distTarget = t;
    }

    // Obstacle check
    if (distObstacle === RAY_MAX_LENGTH) {
      for (const obs of map.obstacles) {
        if (rectContains(obs, rx, ry)) {
          distObstacle = t;
          break;
        }
      }
    }

    if (distBorder < RAY_MAX_LENGTH && distTarget < RAY_MAX_LENGTH && distObstacle < RAY_MAX_LENGTH) break;
  }

  return [
    distBorder / RAY_MAX_LENGTH,
    distObstacle / RAY_MAX_LENGTH,
    distTarget / RAY_MAX_LENGTH,
  ];
}

function buildInputs(unit: UnitState, rayCount: number, map: MapConfig): number[] {
  const inputs: number[] = [
    unit.speed / MAX_SPEED,
    (unit.angle % (2 * Math.PI)) / (2 * Math.PI),
  ];
  for (let r = 0; r < rayCount; r++) {
    const rayAngle = unit.angle + (rayCount === 1 ? 0 : (r / (rayCount - 1) - 0.5)) * Math.PI;
    const [b, o, t] = castRay(unit.x, unit.y, rayAngle, map);
    inputs.push(b, o, t);
  }
  return inputs;
}

function targetCenter(map: MapConfig): { cx: number; cy: number } {
  return {
    cx: map.target.x + map.target.w / 2,
    cy: map.target.y + map.target.h / 2,
  };
}

export function runSimulation(
  map: MapConfig,
  nnConfig: NNConfig,
  unitCount: number,
  rayCount: number,
  simDuration: number,
  tickRate: number,
  prevAlphaWeights: NNWeights | null,
  prevUnitWeights: NNWeights[] | null,
  mutationRate: number,
  reproductionRate: number,
): { blob: Buffer; unitWeightsBlob: Buffer; fitnessScores: FitnessScore[]; alphaWeights: NNWeights } {
  const inputSize = 2 + 3 * rayCount;
  const totalTicks = simDuration * tickRate;

  // Initialize units — unit 0 is always the unmutated alpha (elitism)
  const units: UnitState[] = Array.from({ length: unitCount }, (_, i) => {
    let weights: NNWeights;
    if (prevAlphaWeights && prevUnitWeights) {
      weights = i === 0
        ? prevAlphaWeights
        : reproduce(prevAlphaWeights, prevUnitWeights[i] ?? prevAlphaWeights, mutationRate, 0.2, reproductionRate);
    } else {
      weights = randomWeights(inputSize, nnConfig, NN_OUTPUT_SIZE);
    }
    return {
      x: map.width * 0.1 + Math.random() * map.width * 0.1,
      y: map.height * 0.1 + Math.random() * map.height * 0.8,
      angle: Math.random() * 2 * Math.PI,
      speed: 1,
      alive: true,
      reached: false,
      weights,
      minDistToTarget: Infinity,
      survivedTicks: 0,
      tickReached: -1,
      visitedCells: new Set<number>(),
    };
  });

  const { cx, cy } = targetCenter(map);
  const gridH = Math.ceil(map.height / EXPLORE_CELL);
  const totalCells = Math.ceil(map.width / EXPLORE_CELL) * gridH;
  const tickData: TickUnit[][] = [];

  for (let tick = 0; tick < totalTicks; tick++) {
    const snapshot: TickUnit[] = [];

    for (const unit of units) {
      if (unit.alive) unit.survivedTicks++;

      if (!unit.alive || unit.reached) {
        snapshot.push({ x: unit.x, y: unit.y, a: unit.angle, s: unit.speed, alive: unit.alive, reached: unit.reached });
        continue;
      }

      // NN decision
      const inputs = buildInputs(unit, rayCount, map);
      const action = forward(unit.weights, inputs);

      if (action === OUT_TURN_LEFT) unit.angle -= TURN_SPEED;
      else if (action === OUT_TURN_RIGHT) unit.angle += TURN_SPEED;
      else if (action === OUT_ACCELERATE) unit.speed = Math.min(MAX_SPEED, unit.speed + ACCEL);
      else if (action === OUT_DECELERATE) unit.speed = Math.max(0, unit.speed - ACCEL);

      unit.x += Math.cos(unit.angle) * unit.speed;
      unit.y += Math.sin(unit.angle) * unit.speed;

      // Border collision
      if (unit.x - UNIT_RADIUS < 0 || unit.x + UNIT_RADIUS > map.width ||
        unit.y - UNIT_RADIUS < 0 || unit.y + UNIT_RADIUS > map.height) {
        unit.alive = false;
      }

      // Obstacle collision
      if (unit.alive) {
        for (const obs of map.obstacles) {
          if (rectOverlap(obs, unit.x, unit.y, UNIT_RADIUS)) {
            unit.alive = false;
            break;
          }
        }
      }

      // Target check
      if (unit.alive && rectOverlap(map.target, unit.x, unit.y, UNIT_RADIUS)) {
        unit.reached = true;
        unit.speed = 0;
        unit.tickReached = tick;
      }

      // Track min distance to target
      const dist = Math.hypot(unit.x - cx, unit.y - cy);
      if (dist < unit.minDistToTarget) unit.minDistToTarget = dist;

      // Track explored cells
      unit.visitedCells.add(Math.floor(unit.x / EXPLORE_CELL) * gridH + Math.floor(unit.y / EXPLORE_CELL));

      snapshot.push({ x: unit.x, y: unit.y, a: unit.angle, s: unit.speed, alive: unit.alive, reached: unit.reached });
    }

    tickData.push(snapshot);
  }

  // Fitness scores — weighted sum of four components
  const fitnessScores: FitnessScore[] = units.map((u, i) => {
    const distScore     = 1 / (1 + u.minDistToTarget);
    const speedScore    = u.tickReached >= 0 ? 1 - u.tickReached / totalTicks : 0;
    const survivalScore = u.survivedTicks / totalTicks;
    const exploreScore  = u.visitedCells.size / totalCells;
    const score = W_DISTANCE * distScore + W_SPEED * speedScore + W_SURVIVAL * survivalScore + W_EXPLORE * exploreScore;
    return { unitIndex: i, score };
  });

  // Alpha = highest fitness
  let alphaIdx = 0;
  for (let i = 1; i < fitnessScores.length; i++) {
    if (fitnessScores[i].score > fitnessScores[alphaIdx].score) alphaIdx = i;
  }
  const alphaWeights = units[alphaIdx].weights;

  // Compress tick data
  const tickBlob: TickBlob = { ticks: tickData };
  const blob = deflateSync(Buffer.from(JSON.stringify(tickBlob)));

  // Compress unit weights
  const unitWeightsBlob: UnitWeightsBlob = { weights: units.map(u => u.weights) };
  const unitWeightsBlobCompressed = deflateSync(Buffer.from(JSON.stringify(unitWeightsBlob)));

  return { blob, unitWeightsBlob: unitWeightsBlobCompressed, fitnessScores, alphaWeights };
}
