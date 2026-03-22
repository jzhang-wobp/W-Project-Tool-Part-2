export interface BoardSearch {
  id: string;
  name: string;
}

export interface AirtableCandidate {
  id: string;
  name: string;
  linkedIn: string;
  currentCompany: string;
  currentJobTitle: string;
  location: string;
  tags: string;
  previousExperiences: string;
  boardSearch: string;
  airtableUrl: string;
}

export interface RankedCandidate extends AirtableCandidate {
  rank: number;
  score: number;
  explanation: string;
}

export interface SearchResponse {
  results: RankedCandidate[];
  totalFound: number;
  keywords: string[];
  message?: string;
  error?: string;
}
