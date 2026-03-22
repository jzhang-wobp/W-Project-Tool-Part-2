import { NextResponse } from 'next/server';
import { fetchBoardSearches } from '@/lib/airtable';

export async function GET() {
  try {
    const searches = await fetchBoardSearches();
    return NextResponse.json({ searches });
  } catch (error) {
    console.error('Failed to fetch board searches:', error);
    return NextResponse.json({ error: 'Failed to fetch board searches' }, { status: 500 });
  }
}
