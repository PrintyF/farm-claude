import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../../lib/db';
import type { Population } from '../../../../shared/types';

export async function GET() {
  const db = getDb();
  const rows = db.prepare(`
    SELECT p.*, COUNT(g.id) as generation_count
    FROM populations p
    LEFT JOIN generations g ON g.population_id = p.id
    GROUP BY p.id
    ORDER BY p.created_at DESC
  `).all() as (Population & { generation_count: number })[];

  const populations = rows.map(r => ({
    id: r.id,
    name: r.name,
    unitCount: (r as any).unit_count,
    rayCount: (r as any).ray_count,
    simDuration: (r as any).sim_duration,
    tickRate: (r as any).tick_rate,
    mutationRate: (r as any).mutation_rate,
    reproductionRate: (r as any).reproduction_rate,
    nnConfig: JSON.parse((r as any).nn_config),
    mapConfig: JSON.parse((r as any).map_config),
    fitnessType: (r as any).fitness_type,
    createdAt: (r as any).created_at,
    generationCount: (r as any).generation_count,
  }));

  return NextResponse.json(populations);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, unitCount = 50, rayCount = 8, simDuration = 60, tickRate = 60, mutationRate = 0.05, reproductionRate = 0.5, nnConfig, mapConfig, fitnessType = 'target' } = body;

  if (!name || !nnConfig || !mapConfig) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const db = getDb();
  const id = uuidv4();
  const now = Date.now();

  db.prepare(`
    INSERT INTO populations (id, name, unit_count, ray_count, sim_duration, tick_rate, mutation_rate, reproduction_rate, nn_config, map_config, fitness_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, unitCount, rayCount, simDuration, tickRate, mutationRate, reproductionRate, JSON.stringify(nnConfig), JSON.stringify(mapConfig), fitnessType, now);

  return NextResponse.json({ id, name, unitCount, rayCount, simDuration, tickRate, mutationRate, reproductionRate, nnConfig, mapConfig, fitnessType, createdAt: now }, { status: 201 });
}
