export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapConfig {
  width: number;
  height: number;
  obstacles: Rect[];
  target: Rect;
}

export interface NNConfig {
  layers: number[]; // hidden layer sizes, e.g. [16, 8]
}

export interface NNLayerWeights {
  w: number[]; // flat row-major weight matrix [out * in]
  b: number[]; // bias vector [out]
}

export interface NNWeights {
  layers: NNLayerWeights[];
}

/** Compact per-tick unit state for replay blob */
export interface TickUnit {
  x: number;
  y: number;
  a: number;   // angle in radians
  s: number;   // speed
  alive: boolean;
  reached: boolean;
}

/** The full tick blob stored gzipped in SQLite */
export interface TickBlob {
  ticks: TickUnit[][];  // [tick_index][unit_index]
}

/** All unit weights for a generation, stored compressed */
export interface UnitWeightsBlob {
  weights: NNWeights[];  // [unit_index]
}

export interface FitnessScore {
  unitIndex: number;
  score: number;
}

export interface Population {
  id: string;
  name: string;
  unitCount: number;
  rayCount: number;
  simDuration: number;   // seconds
  tickRate: number;      // ticks/sec
  mutationRate: number;  // per-weight mutation probability
  reproductionRate: number; // alpha-blend ratio (0=own, 1=alpha)
  nnConfig: NNConfig;
  mapConfig: MapConfig;
  fitnessType: string;
  createdAt: number;
}

export interface GenerationMeta {
  id: string;
  populationId: string;
  generationNumber: number;
  fitnessScores: FitnessScore[];
  createdAt: number;
}
