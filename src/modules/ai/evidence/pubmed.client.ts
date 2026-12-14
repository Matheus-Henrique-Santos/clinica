import { AiProviderError } from '../providers/ai-provider';
import { Article, LiteratureSource, pubmedUrl } from './literature';

const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';

export interface PubMedOptions {
  apiKey?: string;
  email?: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decode(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, code: string) => {
      if (code[0] === '#') {
        const n =
          code[1].toLowerCase() === 'x'
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function first(xml: string, tag: string): string {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(
    xml,
  );
  return match ? decode(match[1]) : '';
}

function all(xml: string, tag: string): string[] {
  return [
    ...xml.matchAll(
      new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'),
    ),
  ].map((m) => m[1]);
}

/** Parses an EFetch PubMed XML document into articles. */
export function parsePubmedXml(xml: string): Article[] {
  return all(xml, 'PubmedArticle').map((article) => {
    const pmid = first(article, 'PMID');
    const labelled = [
      ...article.matchAll(
        /<AbstractText(?:\s[^>]*?Label="([^"]*)")?[^>]*>([\s\S]*?)<\/AbstractText>/g,
      ),
    ].map(([, label, text]) =>
      label ? `${label}: ${decode(text)}` : decode(text),
    );
    const journal = all(article, 'Journal')[0] ?? '';
    const pubDate = all(article, 'PubDate')[0] ?? '';
    const authors = all(article, 'Author')
      .slice(0, 3)
      .map((a) => `${first(a, 'LastName')} ${first(a, 'Initials')}`.trim())
      .filter(Boolean);
    return {
      pmid,
      title: first(article, 'ArticleTitle'),
      abstract: labelled.join(' '),
      journal: first(journal, 'Title') || first(journal, 'ISOAbbreviation'),
      year: first(pubDate, 'Year') || first(pubDate, 'MedlineDate').slice(0, 4),
      authors,
      url: pubmedUrl(pmid),
    };
  });
}

/**
 * NCBI E-utilities: ESearch (relevance) then EFetch for titles and
 * abstracts. Free; an API key and contact e-mail raise the rate limit.
 */
export class PubMedClient implements LiteratureSource {
  readonly name = 'pubmed';

  constructor(private readonly options: PubMedOptions) {}

  async search(query: string, max: number): Promise<Article[]> {
    const search = (await this.get('esearch.fcgi', {
      db: 'pubmed',
      term: query,
      retmax: String(max),
      sort: 'relevance',
      retmode: 'json',
    }).then((r) => r.json())) as { esearchresult?: { idlist?: string[] } };
    const ids = search.esearchresult?.idlist ?? [];
    if (ids.length === 0) {
      return [];
    }
    const xml = await this.get('efetch.fcgi', {
      db: 'pubmed',
      id: ids.join(','),
      retmode: 'xml',
    }).then((r) => r.text());
    // Keep the relevance order of ESearch.
    const byId = new Map(parsePubmedXml(xml).map((a) => [a.pmid, a]));
    return ids.map((id) => byId.get(id)).filter((a): a is Article => !!a);
  }

  private async get(path: string, params: Record<string, string>) {
    const query = new URLSearchParams({
      ...params,
      tool: 'controlador_agendas',
      ...(this.options.email && { email: this.options.email }),
      ...(this.options.apiKey && { api_key: this.options.apiKey }),
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const response = await (this.options.fetchImpl ?? fetch)(
        `${EUTILS}/${path}?${query.toString()}`,
        { signal: controller.signal },
      );
      if (!response.ok) {
        throw new AiProviderError(
          `PubMed respondeu ${response.status}`,
          response.status === 429 || response.status >= 500,
          response.status,
        );
      }
      return response;
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(
        controller.signal.aborted
          ? 'PubMed não respondeu a tempo'
          : 'Falha de rede ao consultar o PubMed',
        true,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Offline stand-in with clearly fictitious records (dev and tests). */
export class FakeLiteratureSource implements LiteratureSource {
  readonly name = 'fake';

  search(query: string, max: number): Promise<Article[]> {
    const topic = query.slice(0, 60);
    return Promise.resolve(
      [1, 2, 3].slice(0, max).map((n) => ({
        pmid: String(90000000 + n),
        title: `[Exemplo ${n}] Estudo fictício sobre ${topic}`,
        abstract: `Resumo fictício ${n} para desenvolvimento: exercício terapêutico reduziu a dor em comparação ao controle.`,
        journal: 'Revista de Demonstração',
        year: String(2020 + n),
        authors: ['Autor A', 'Autor B'],
        url: pubmedUrl(String(90000000 + n)),
      })),
    );
  }
}
