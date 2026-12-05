/** A paper returned by the literature search. */
export interface Article {
  pmid: string;
  title: string;
  abstract: string;
  journal: string;
  year: string;
  authors: string[];
  url: string;
}

/** Where evidence comes from (PubMed in production, a fake in tests). */
export interface LiteratureSource {
  readonly name: string;
  search(query: string, max: number): Promise<Article[]>;
}

export const LITERATURE_SOURCE = Symbol('LITERATURE_SOURCE');

export function pubmedUrl(pmid: string): string {
  return `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
}
