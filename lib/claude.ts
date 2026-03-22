import Anthropic from '@anthropic-ai/sdk';
import { AirtableCandidate, RankedCandidate } from '@/types/candidate';

function getClient() {
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
}

function parseJSON<T>(text: string, fallback: T): T {
  // Strip markdown code fences if present
  const cleaned = text.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Try extracting a JSON array from the text
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

/**
 * Step 1: Ask Claude to extract search keywords from the role description.
 * These are used to filter Airtable before doing the full ranking.
 */
export async function extractSearchKeywords(roleDescription: string): Promise<string[]> {
  const client = getClient();

  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 500,
    messages: [
      {
        role: 'user',
        content: `Extract search keywords from this board role description to find matching candidates in a database.

Role description:
${roleDescription}

Return a JSON array of 6-10 specific keywords and short phrases to search across candidate profiles. Focus on:
- Job functions and titles (e.g., "CFO", "Chief Financial Officer", "finance")
- Industries and sectors (e.g., "healthcare", "technology", "retail", "consumer")
- Key skills and competencies (e.g., "M&A", "IPO", "audit", "compliance", "operations")
- Seniority signals if relevant (e.g., "CEO", "partner", "managing director", "president")

Return ONLY a valid JSON array of strings, nothing else. Example:
["CFO", "finance", "healthcare", "M&A", "audit committee"]`,
      },
    ],
  });

  const text = message.content[0].type === 'text' ? message.content[0].text : '[]';
  const result = parseJSON<string[]>(text, []);
  return Array.isArray(result) ? result : [];
}

/**
 * Formats a single candidate for inclusion in the Claude ranking prompt.
 * Truncates Previous experiences to avoid token overload across 100 candidates.
 */
function formatCandidate(candidate: AirtableCandidate, index: number): string {
  const experience = candidate.previousExperiences
    ? candidate.previousExperiences.slice(0, 600)
    : 'Not provided';

  const lines = [
    `[${index + 1}] ${candidate.name}`,
    `Current: ${candidate.currentJobTitle || 'N/A'} at ${candidate.currentCompany || 'N/A'}`,
    `Location: ${candidate.location || 'N/A'}`,
  ];

  if (candidate.tags) lines.push(`Tags: ${candidate.tags}`);
  if (candidate.boardSearch) lines.push(`Board Searches - Potential: ${candidate.boardSearch}`);
  lines.push(`Experience: ${experience}`);

  return lines.join('\n');
}

/**
 * Step 2: Ask Claude to rank and explain the best-fit candidates for the role.
 */
export async function rankCandidates(
  roleDescription: string,
  candidates: AirtableCandidate[]
): Promise<RankedCandidate[]> {
  const client = getClient();

  const candidateList = candidates
    .map((c, i) => formatCandidate(c, i))
    .join('\n\n---\n\n');

  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 8000,
    messages: [
      {
        role: 'user',
        content: `You are an expert board search consultant. Rank these candidates for the board role below.

BOARD ROLE DESCRIPTION:
${roleDescription}

CANDIDATES:
${candidateList}

Select and rank the top 30 best-fit candidates. For each candidate include:
- candidateIndex: the number in brackets [N] from the list above (1-based)
- score: 1–10 fit rating (10 = exceptional fit)
- explanation: 2–3 sentences citing specific experience, titles, or industries that make them a strong fit for this role

Return ONLY valid JSON — no markdown, no code blocks, just the raw array:
[
  {
    "candidateIndex": 1,
    "score": 9,
    "explanation": "..."
  }
]`,
      },
    ],
  });

  const text = message.content[0].type === 'text' ? message.content[0].text : '[]';
  const rankings = parseJSON<Array<{ candidateIndex: number; score: number; explanation: string }>>(
    text,
    []
  );

  return rankings
    .filter((r) => r.candidateIndex >= 1 && r.candidateIndex <= candidates.length)
    .map((r, rank) => ({
      ...candidates[r.candidateIndex - 1],
      rank: rank + 1,
      score: r.score,
      explanation: r.explanation,
    }));
}
