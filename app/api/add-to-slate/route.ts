import { NextRequest, NextResponse } from 'next/server';
import { addCandidateToSlate } from '@/lib/airtable';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { candidateId, boardSearchId } = body as {
      candidateId?: string;
      boardSearchId?: string;
    };

    if (!candidateId || !boardSearchId) {
      return NextResponse.json(
        { error: 'candidateId and boardSearchId are required' },
        { status: 400 }
      );
    }

    await addCandidateToSlate(candidateId, boardSearchId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to add candidate to slate:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: `Failed to add to slate: ${message}` }, { status: 500 });
  }
}
