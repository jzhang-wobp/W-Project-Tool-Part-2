'use client';

import { useState, useEffect, useRef } from 'react';
import { RankedCandidate, BoardSearch } from '@/types/candidate';

export default function Home() {
  const [roleDescription, setRoleDescription] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<RankedCandidate[]>([]);
  const [meta, setMeta] = useState<{
    totalFound: number;
    keywords: string[];
    message?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchStep, setSearchStep] = useState<0 | 1 | 2 | 3>(0);
  const [stepLabel, setStepLabel] = useState<string>('');

  // Board searches for the "Add to Slate" dropdown — loaded once on mount
  const [boardSearches, setBoardSearches] = useState<BoardSearch[]>([]);

  useEffect(() => {
    fetch('/api/board-searches')
      .then((r) => r.json())
      .then((data) => {
        if (data.searches) setBoardSearches(data.searches);
      })
      .catch(() => {
        // Non-critical — Add to Slate just won't show options
      });
  }, []);

  const handleSearch = async () => {
    if (!roleDescription.trim() || isLoading) return;

    setIsLoading(true);
    setError(null);
    setResults([]);
    setMeta(null);
    setSearchStep(0);
    setStepLabel('');

    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleDescription }),
      });

      if (!response.body) {
        setError('No response from server. Please try again.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let receivedDone = false;

      outer: while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const part of parts) {
          if (!part.trim()) continue;
          const lines = part.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) eventName = line.slice(7).trim();
            if (line.startsWith('data: ')) dataLine = line.slice(6).trim();
          }
          if (!dataLine) continue;

          let payload: Record<string, unknown>;
          try { payload = JSON.parse(dataLine); } catch { continue; }

          if (eventName === 'progress') {
            setSearchStep(payload.step as 1 | 2 | 3);
            setStepLabel(payload.label as string);
          } else if (eventName === 'done') {
            receivedDone = true;
            setResults(payload.results as RankedCandidate[]);
            setMeta({
              totalFound: payload.totalFound as number,
              keywords: payload.keywords as string[],
              message: payload.message as string | undefined,
            });
            break outer;
          } else if (eventName === 'error') {
            setError((payload.error as string) || 'Something went wrong. Please try again.');
            break outer;
          }
        }
      }

      if (!receivedDone) {
        setError((e) => e ?? 'Search ended unexpectedly. Please try again.');
      }
    } catch {
      setError('Failed to reach the server. Please try again.');
    } finally {
      setIsLoading(false);
      setSearchStep(0);
      setStepLabel('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      handleSearch();
    }
  };

  const handleExport = () => {
    const headers = ['Rank', 'Name', 'Current Job Title', 'LinkedIn', 'Airtable Record', 'Why They\'re a Good Fit'];
    const rows = results.map((c) => [
      c.rank,
      c.name,
      c.currentJobTitle || '',
      c.linkedIn || '',
      c.airtableUrl || '',
      c.explanation,
    ]);

    const escape = (val: string | number) => {
      const str = String(val);
      return str.includes(',') || str.includes('"') || str.includes('\n')
        ? `"${str.replace(/"/g, '""')}"`
        : str;
    };

    const csv = [headers, ...rows].map((row) => row.map(escape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `board-candidates-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-[#1a2744] text-white px-8 py-5 shadow-lg">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-wide">Board Candidate Matcher</h1>
            <p className="text-blue-300 text-xs mt-0.5">AI-powered search across your candidate database</p>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10">
        {/* Search Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 mb-8">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">
            Role Description
          </label>
          <textarea
            className="w-full h-44 p-4 border border-slate-200 rounded-xl text-slate-800 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm leading-relaxed placeholder:text-slate-400"
            placeholder={`Describe the board role you're looking to fill. Be specific — the more detail you provide, the better the matches.\n\nExample: "We're looking for a board director for a Series B healthtech company (~$30M ARR). Ideal candidate is a former C-suite executive with deep healthcare or life sciences experience, ideally with prior public company board experience and an audit or compensation committee background."`}
            value={roleDescription}
            onChange={(e) => setRoleDescription(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <div className="flex items-center justify-between mt-4">
            <p className="text-xs text-slate-400">⌘ + Enter to search</p>
            <button
              onClick={handleSearch}
              disabled={isLoading || !roleDescription.trim()}
              className="bg-[#1a2744] text-white px-7 py-2.5 rounded-lg text-sm font-medium hover:bg-[#243560] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {isLoading ? 'Searching…' : 'Find Candidates'}
            </button>
          </div>
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center py-24">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">
              {searchStep > 0 ? `Step ${searchStep} of 3` : 'Starting…'}
            </p>
            <div className="w-72 h-1.5 bg-slate-200 rounded-full overflow-hidden mb-4">
              <div
                className="h-full bg-blue-500 rounded-full transition-all duration-500 ease-out"
                style={{ width: `${searchStep === 0 ? 0 : (searchStep / 3) * 100}%` }}
              />
            </div>
            <p className="text-sm text-slate-500">
              {stepLabel || 'Preparing search…'}
            </p>
          </div>
        )}

        {/* Error */}
        {error && !isLoading && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Results header */}
        {meta && !isLoading && (
          <div className="mb-5">
            {meta.message ? (
              <p className="text-slate-500 text-sm">{meta.message}</p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-slate-600">
                    Reviewed{' '}
                    <span className="font-semibold text-slate-800">{meta.totalFound}</span>{' '}
                    matching candidates
                  </p>
                  <span className="text-slate-300">·</span>
                  <div className="flex flex-wrap gap-1.5">
                    {meta.keywords.map((kw) => (
                      <span
                        key={kw}
                        className="bg-blue-50 text-blue-600 text-xs px-2.5 py-1 rounded-full border border-blue-100"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
                {results.length > 0 && (
                  <button
                    onClick={handleExport}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:border-slate-400 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5"
                  >
                    ↓ Export CSV
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Candidate cards */}
        {results.length > 0 && !isLoading && (
          <div className="space-y-4">
            {results.map((candidate) => (
              <CandidateCard
                key={candidate.id}
                candidate={candidate}
                boardSearches={boardSearches}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const color =
    score >= 8
      ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
      : score >= 6
        ? 'bg-amber-100 text-amber-700 border-amber-200'
        : 'bg-slate-100 text-slate-600 border-slate-200';

  return (
    <span className={`text-sm font-bold px-3 py-1 rounded-full border ${color}`}>
      {score}/10
    </span>
  );
}

function CandidateCard({
  candidate,
  boardSearches,
}: {
  candidate: RankedCandidate;
  boardSearches: BoardSearch[];
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addedSearchName, setAddedSearchName] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!dropdownOpen) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [dropdownOpen]);

  const handleAddToSlate = async (search: BoardSearch) => {
    setDropdownOpen(false);
    setAdding(true);
    setAddError(null);

    try {
      const res = await fetch('/api/add-to-slate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateId: candidate.id, boardSearchId: search.id }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to add');
      }

      setAddedSearchName(search.name);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to add to slate');
    } finally {
      setAdding(false);
    }
  };

  // Airtable linked record fields return raw record IDs (e.g. "recXXXXXX") — skip those
  const isAirtableRecordId = (val: string) => /^rec[A-Za-z0-9]{8,}$/.test(val.trim());

  const subtitle = [candidate.currentJobTitle, candidate.currentCompany]
    .filter((v) => Boolean(v) && !isAirtableRecordId(v!))
    .join(' · ');

  const tags = candidate.tags
    ? candidate.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 hover:shadow-md transition-shadow">
      {/* Top row */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap mb-1">
            <span className="text-sm font-bold text-slate-400 w-5 shrink-0">
              #{candidate.rank}
            </span>
            <h3 className="text-base font-semibold text-slate-900">{candidate.name}</h3>
            {candidate.boardSearch && (
              <span className="bg-violet-100 text-violet-700 text-xs px-2 py-0.5 rounded-full border border-violet-200 font-medium">
                Prior Slate
              </span>
            )}
            {addedSearchName && (
              <span className="bg-emerald-100 text-emerald-700 text-xs px-2 py-0.5 rounded-full border border-emerald-200 font-medium">
                Added to {addedSearchName} ✓
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-sm text-slate-500 ml-7">
              {subtitle}
              {candidate.location && (
                <span className="text-slate-400"> · {candidate.location}</span>
              )}
            </p>
          )}
        </div>

        {/* Score + LinkedIn */}
        <div className="flex items-center gap-2 shrink-0">
          <ScoreBadge score={candidate.score} />
          {candidate.linkedIn && (
            <a
              href={candidate.linkedIn}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-blue-600 hover:text-blue-800 border border-blue-200 hover:border-blue-400 px-3 py-1.5 rounded-lg hover:bg-blue-50 transition-colors"
            >
              LinkedIn →
            </a>
          )}
        </div>
      </div>

      {/* Explanation */}
      <p className="mt-4 ml-7 text-sm text-slate-700 leading-relaxed">{candidate.explanation}</p>

      {/* Tags */}
      {tags.length > 0 && (
        <div className="mt-3 ml-7 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="bg-slate-100 text-slate-500 text-xs px-2 py-0.5 rounded"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Add to Slate */}
      <div className="mt-4 ml-7 flex items-center gap-3">
        {addError && (
          <span className="text-xs text-red-500">{addError}</span>
        )}

        {!addedSearchName && (
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setDropdownOpen((o) => !o)}
              disabled={adding || boardSearches.length === 0}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 border border-slate-200 hover:border-slate-400 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              {adding ? (
                <>
                  <span className="w-3 h-3 border-2 border-slate-300 border-t-slate-600 rounded-full animate-spin" />
                  Adding…
                </>
              ) : (
                <>+ Add to Slate</>
              )}
            </button>

            {dropdownOpen && boardSearches.length > 0 && (
              <div className="absolute left-0 top-full mt-1 z-10 bg-white border border-slate-200 rounded-xl shadow-lg min-w-52 overflow-hidden">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest px-3 pt-3 pb-1.5">
                  Active Searches
                </p>
                {boardSearches.map((search) => (
                  <button
                    key={search.id}
                    onClick={() => handleAddToSlate(search)}
                    className="w-full text-left text-sm text-slate-700 px-3 py-2 hover:bg-slate-50 transition-colors"
                  >
                    {search.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
