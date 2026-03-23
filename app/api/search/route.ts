import { NextRequest } from 'next/server';
import { extractSearchKeywords, rankCandidates } from '@/lib/claude';
import { searchCandidates } from '@/lib/airtable';

const encoder = new TextEncoder();

function sseEvent(eventName: string, payload: object): Uint8Array {
  return encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const { roleDescription } = body as { roleDescription?: string };

  const stream = new ReadableStream({
    async start(controller) {
      if (!roleDescription?.trim()) {
        controller.enqueue(sseEvent('error', { error: 'Role description is required' }));
        controller.close();
        return;
      }

      try {
        // Step 1: Extract keywords
        controller.enqueue(sseEvent('progress', { step: 1, label: 'Extracting keywords…' }));
        const keywords = await extractSearchKeywords(roleDescription);

        if (keywords.length === 0) {
          controller.enqueue(sseEvent('error', {
            error: 'Could not extract search criteria from the role description. Please add more detail.',
          }));
          controller.close();
          return;
        }

        // Step 2: Search Airtable
        controller.enqueue(sseEvent('progress', { step: 2, label: 'Searching candidates…' }));
        const candidates = await searchCandidates(keywords);

        if (candidates.length === 0) {
          controller.enqueue(sseEvent('done', {
            results: [],
            totalFound: 0,
            keywords,
            message: 'No candidates found matching these criteria. Try broadening the role description or using different terminology.',
          }));
          controller.close();
          return;
        }

        const shuffled = [...candidates].sort(() => Math.random() - 0.5);

        // Step 3: Rank with Claude
        controller.enqueue(sseEvent('progress', {
          step: 3,
          label: `Ranking ${candidates.length} matches…`,
          candidateCount: candidates.length,
        }));
        const rankedCandidates = await rankCandidates(roleDescription, shuffled.slice(0, 400));

        controller.enqueue(sseEvent('done', {
          results: rankedCandidates,
          totalFound: candidates.length,
          keywords,
        }));
      } catch (error) {
        console.error('Search error:', error);
        let message = 'Unknown error';
        if (error instanceof Error) message = error.message;
        else if (typeof error === 'object' && error !== null) message = JSON.stringify(error);
        else if (typeof error === 'string') message = error;
        controller.enqueue(sseEvent('error', { error: `Search failed: ${message}` }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
