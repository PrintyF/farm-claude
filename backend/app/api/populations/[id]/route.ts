import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '../../../../lib/db';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const row = db.prepare('SELECT * FROM populations WHERE id = ?').get(id) as any;
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  return NextResponse.json({
    id: row.id,
    name: row.name,
    unitCount: row.unit_count,
    rayCount: row.ray_count,
    simDuration: row.sim_duration,
    tickRate: row.tick_rate,
    nnConfig: JSON.parse(row.nn_config),
    mapConfig: JSON.parse(row.map_config),
    fitnessType: row.fitness_type,
    createdAt: row.created_at,
  });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const result = db.prepare('DELETE FROM populations WHERE id = ?').run(id);
  if (result.changes === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
