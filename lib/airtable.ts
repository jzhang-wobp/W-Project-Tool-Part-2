import Airtable from 'airtable';
import { AirtableCandidate, BoardSearch } from '@/types/candidate';

const TABLE_NAME = process.env.AIRTABLE_TABLE_NAME || 'Candidates';
const BOARD_SEARCHES_TABLE = 'Board Searches and Roundups';

const FIELDS = [
  'Name',
  'Link To LinkedIn',
  'Current Company',
  'Current Job Title',
  'Location',
  'Tags',
  'Previous Experience',
  'Board Searches: Potential',
] as const;

function getBase() {
  return new Airtable({ apiKey: process.env.AIRTABLE_API_KEY }).base(
    process.env.AIRTABLE_BASE_ID!
  );
}

function sanitizeKeyword(keyword: string): string {
  // Remove characters that would break Airtable formula strings
  return keyword.replace(/["'\\]/g, '').toLowerCase().trim();
}

/**
 * Builds an Airtable formula that matches records containing any of the given keywords
 * across the most useful text fields for candidate matching.
 */
function buildSearchFormula(keywords: string[]): string {
  const sanitized = keywords
    .map(sanitizeKeyword)
    .filter((k) => k.length > 1)
    .slice(0, 8); // Keep formula length manageable

  if (sanitized.length === 0) return '1'; // Match all if no keywords

  const conditions = sanitized.flatMap((keyword) => [
    `SEARCH("${keyword}", LOWER({Previous Experience}))`,
    `SEARCH("${keyword}", LOWER({Current Job Title}))`,
    `SEARCH("${keyword}", LOWER({Current Company}))`,
    `SEARCH("${keyword}", LOWER({Tags}))`,
  ]);

  return `OR(${conditions.join(', ')})`;
}

function mapRecord(record: Airtable.Record<Airtable.FieldSet>): AirtableCandidate {
  function get(field: string): string {
    const val = record.get(field);
    if (val === null || val === undefined) return '';
    if (Array.isArray(val)) return val.join(', ');
    if (typeof val === 'boolean') return val ? 'Yes' : '';
    return String(val);
  }

  return {
    id: record.id,
    name: get('Name'),
    linkedIn: get('Link To LinkedIn'),
    currentCompany: get('Current Company'),
    currentJobTitle: get('Current Job Title'),
    location: get('Location'),
    tags: get('Tags'),
    previousExperiences: get('Previous Experience'),
    boardSearch: get('Board Searches: Potential'),
    airtableUrl: `https://airtable.com/${process.env.AIRTABLE_BASE_ID}/${process.env.AIRTABLE_TABLE_ID}/${record.id}`,
  };
}

/**
 * Fetches active board searches from the "Current/Potential Searches" view.
 * These are searches in Stage 0, 1, or 2 — used to populate the "Add to Slate" dropdown.
 */
export async function fetchBoardSearches(): Promise<BoardSearch[]> {
  const base = getBase();
  const searches: BoardSearch[] = [];

  await new Promise<void>((resolve, reject) => {
    base(BOARD_SEARCHES_TABLE)
      .select({
        view: 'Current/Potential Searches',
        fields: ['Search Name'],
      })
      .eachPage(
        (records, fetchNextPage) => {
          records.forEach((record) => {
            const name = record.get('Search Name');
            if (name && typeof name === 'string') {
              searches.push({ id: record.id, name });
            }
          });
          fetchNextPage();
        },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
  });

  return searches;
}

/**
 * Adds a candidate to a board search's "Potential" slate.
 * Re-fetches the candidate's current links first to avoid overwriting existing ones.
 */
export async function addCandidateToSlate(
  candidateId: string,
  boardSearchId: string
): Promise<void> {
  const base = getBase();

  // Re-fetch the candidate's current "Board Searches: Potential" to preserve existing links
  const record = await new Promise<Airtable.Record<Airtable.FieldSet>>((resolve, reject) => {
    base(TABLE_NAME).find(candidateId, (err, rec) => {
      if (err || !rec) reject(err ?? new Error('Candidate not found'));
      else resolve(rec);
    });
  });

  const existing = record.get('Board Searches: Potential');
  const existingIds: string[] = Array.isArray(existing) ? (existing as string[]) : [];

  // Only update if this search isn't already linked
  if (existingIds.includes(boardSearchId)) return;

  const newIds = [...existingIds, boardSearchId];

  await new Promise<void>((resolve, reject) => {
    base(TABLE_NAME).update(
      candidateId,
      { 'Board Searches: Potential': newIds },
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
}

export async function searchCandidates(keywords: string[]): Promise<AirtableCandidate[]> {
  const base = getBase();
  const formula = buildSearchFormula(keywords);
  const records: AirtableCandidate[] = [];

  await new Promise<void>((resolve, reject) => {
    base(TABLE_NAME)
      .select({
        view: 'All Potential Board Candidates',
        filterByFormula: formula,
        maxRecords: 1000, // fetch broadly; we shuffle + cap before sending to Claude
        fields: [...FIELDS],
      })
      .eachPage(
        (pageRecords, fetchNextPage) => {
          pageRecords.forEach((record) => records.push(mapRecord(record)));
          fetchNextPage();
        },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
  });

  return records;
}
