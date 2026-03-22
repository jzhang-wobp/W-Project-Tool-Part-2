import { NextRequest, NextResponse } from 'next/server';
import { extractSearchKeywords, rankCandidates } from '@/lib/claude';
import { searchCandidates } from '@/lib/airtable';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { roleDescription } = body as { roleDescription?: string };

    if (!roleDescription?.trim()) {
      return NextResponse.json({ error: 'Role description is required' }, { status: 400 });
    }

    // Step 1: Extract search keywords from the role description
    const keywords = await extractSearchKeywords(roleDescription);

    if (keywords.length === 0) {
      return NextResponse.json(
        { error: 'Could not extract search criteria from the role description. Please add more detail.' },
        { status: 400 }
      );
    }

    // Step 2: Filter Airtable using extracted keywords
    const candidates = await searchCandidates(keywords);

    if (candidates.length === 0) {
      return NextResponse.json({
        results: [],
        totalFound: 0,
        keywords,
        message:
          'No candidates found matching these criteria. Try broadening the role description or using different terminology.',
      });
    }

    // Shuffle to remove alphabetical bias from the view's sort order,
    // then cap before sending to Claude to manage token usage
    const shuffled = [...candidates].sort(() => Math.random() - 0.5);

    // Step 3: Rank the filtered candidates with Claude
    const rankedCandidates = await rankCandidates(roleDescription, shuffled.slice(0, 400));

    return NextResponse.json({
      results: rankedCandidates,
      totalFound: candidates.length, // reflects total found in Airtable, not the Claude cap
      keywords,
    });
  } catch (error) {
    console.error('Search error:', error);
    let message = 'Unknown error';
    if (error instanceof Error) {
      message = error.message;
    } else if (typeof error === 'object' && error !== null) {
      message = JSON.stringify(error);
    } else if (typeof error === 'string') {
      message = error;
    }
    return NextResponse.json({ error: `Search failed: ${message}` }, { status: 500 });
  }
}
