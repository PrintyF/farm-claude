import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '../../../../../lib/db';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();

  const row = db.prepare(`SELECT unit_weights FROM generations WHERE id = ?`).get(id) as any;
  if (!row) return NextResponse.json({ error: 'Generation not found' }, { status: 404 });
  if (!row.unit_weights) return NextResponse.json({ error: 'No unit weights stored for this generation' }, { status: 404 });

  return new NextResponse(row.unit_weights, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
