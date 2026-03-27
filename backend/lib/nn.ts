import type { NNConfig, NNWeights, NNLayerWeights } from '../../shared/types';

function relu(x: number): number {
  return x > 0 ? x : 0;
}

function softmax(arr: number[]): number[] {
  const max = Math.max(...arr);
  const exps = arr.map(x => Math.exp(x - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map(e => e / sum);
}

/** Layer sizes including input and output */
function layerSizes(inputSize: number, config: NNConfig, outputSize: number): number[] {
  return [inputSize, ...config.layers, outputSize];
}

export function randomWeights(inputSize: number, config: NNConfig, outputSize: number): NNWeights {
  const sizes = layerSizes(inputSize, config, outputSize);
  const layers: NNLayerWeights[] = [];
  for (let i = 1; i < sizes.length; i++) {
    const inSize = sizes[i - 1];
    const outSize = sizes[i];
    const w = Array.from({ length: outSize * inSize }, () => (Math.random() * 2 - 1));
    const b = Array.from({ length: outSize }, () => (Math.random() * 2 - 1));
    layers.push({ w, b });
  }
  return { layers };
}

/** Forward pass. Returns argmax of softmax output (0-4). */
export function forward(weights: NNWeights, inputs: number[]): number {
  let current = inputs;
  for (let l = 0; l < weights.layers.length; l++) {
    const { w, b } = weights.layers[l];
    const outSize = b.length;
    const inSize = current.length;
    const next: number[] = [];
    for (let o = 0; o < outSize; o++) {
      let sum = b[o];
      for (let i = 0; i < inSize; i++) {
        sum += w[o * inSize + i] * current[i];
      }
      next.push(sum);
    }
    // ReLU on hidden layers, softmax on last
    if (l < weights.layers.length - 1) {
      current = next.map(relu);
    } else {
      current = softmax(next);
    }
  }
  // argmax
  let best = 0;
  for (let i = 1; i < current.length; i++) {
    if (current[i] > current[best]) best = i;
  }
  return best;
}

/** Reproduce: blend alpha and own weights, then apply mutation */
export function reproduce(alpha: NNWeights, own: NNWeights, mutationRate = 0.05, mutationStrength = 0.2, reproductionRate = 0.5): NNWeights {
  const layers: NNLayerWeights[] = alpha.layers.map((aLayer, li) => {
    const oLayer = own.layers[li];
    const w = aLayer.w.map((aw, i) => {
      const base = Math.random() < reproductionRate ? aw : oLayer.w[i];
      const mutation = Math.random() < mutationRate ? (Math.random() * 2 - 1) * mutationStrength : 0;
      return base + mutation;
    });
    const b = aLayer.b.map((ab, i) => {
      const base = Math.random() < reproductionRate ? ab : oLayer.b[i];
      const mutation = Math.random() < mutationRate ? (Math.random() * 2 - 1) * mutationStrength : 0;
      return base + mutation;
    });
    return { w, b };
  });
  return { layers };
}
