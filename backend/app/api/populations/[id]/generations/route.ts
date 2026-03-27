import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { inflateSync } from 'zlib';
import { getDb } from '../../../../../lib/db';
import { runSimulation } from '../../../../../lib/simulation';
import type { NNWeights, UnitWeightsBlob } from '../../../../../../shared/types';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();

  const rows = db.prepare(`
    SELECT id, population_id, generation_number, fitness_scores, created_at
    FROM generations
    WHERE population_id = ?
    ORDER BY generation_number ASC
  `).all(id) as any[];

  const generations = rows.map(r => ({
    id: r.id,
    populationId: r.population_id,
    generationNumber: r.generation_number,
    fitnessScores: JSON.parse(r.fitness_scores),
    createdAt: r.created_at,
  }));

  return NextResponse.json(generations);
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();

  const pop = db.prepare('SELECT * FROM populations WHERE id = ?').get(id) as any;
  if (!pop) return NextResponse.json({ error: 'Population not found' }, { status: 404 });

  const nnConfig = JSON.parse(pop.nn_config);
  const mapConfig = JSON.parse(pop.map_config);

  // Get last generation for reproduction
  const lastGen = db.prepare(`
    SELECT alpha_weights, unit_weights, generation_number, id
    FROM generations
    WHERE population_id = ?
    ORDER BY generation_number DESC
    LIMIT 1
  `).get(id) as any;

  let prevAlphaWeights: NNWeights | null = null;
  let prevUnitWeights: NNWeights[] | null = null;

  if (lastGen) {
    prevAlphaWeights = JSON.parse(lastGen.alpha_weights);
    if (lastGen.unit_weights) {
      const blob: UnitWeightsBlob = JSON.parse(inflateSync(lastGen.unit_weights).toString());
      prevUnitWeights = blob.weights;
    } else {
      prevUnitWeights = Array.from({ length: pop.unit_count }, () => prevAlphaWeights!);
    }
  }

  const { blob, unitWeightsBlob, fitnessScores, alphaWeights } = runSimulation(
    mapConfig,
    nnConfig,
    pop.unit_count,
    pop.ray_count,
    pop.sim_duration,
    pop.tick_rate,
    prevAlphaWeights,
    prevUnitWeights,
    pop.mutation_rate ?? 0.05,
    pop.reproduction_rate ?? 0.5,
  );

  const nextGenNumber = lastGen ? lastGen.generation_number + 1 : 1;
  const genId = uuidv4();
  const now = Date.now();

  db.prepare(`
    INSERT INTO generations (id, population_id, generation_number, blob, unit_weights, fitness_scores, alpha_weights, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(genId, id, nextGenNumber, blob, unitWeightsBlob, JSON.stringify(fitnessScores), JSON.stringify(alphaWeights), now);

  return NextResponse.json({
    id: genId,
    populationId: id,
    generationNumber: nextGenNumber,
    fitnessScores,
    createdAt: now,
  }, { status: 201 });
}
