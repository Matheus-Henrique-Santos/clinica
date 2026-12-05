import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { AiProviderError, AiRequest } from '../providers/ai-provider';
import type { AiGatewayService } from '../services/ai-gateway.service';
import { EvidenceService, groundedAnswer } from './evidence.service';
import { Article } from './literature';
import { parsePubmedXml, PubMedClient } from './pubmed.client';

const XML = `<?xml version="1.0"?>
<PubmedArticleSet>
<PubmedArticle><MedlineCitation><PMID Version="1">111</PMID><Article>
<Journal><Title>Journal of Physiotherapy</Title><JournalIssue><PubDate><Year>2021</Year></PubDate></JournalIssue></Journal>
<ArticleTitle>Exercise &amp; <i>low back</i> pain</ArticleTitle>
<Abstract><AbstractText Label="BACKGROUND">Pain is common.</AbstractText><AbstractText Label="RESULTS">Exercise reduced pain (p&lt;0.05).</AbstractText></Abstract>
<AuthorList><Author><LastName>Silva</LastName><Initials>AB</Initials></Author><Author><LastName>Souza</LastName><Initials>C</Initials></Author></AuthorList>
</Article></MedlineCitation></PubmedArticle>
<PubmedArticle><MedlineCitation><PMID Version="1">222</PMID><Article>
<Journal><ISOAbbreviation>Phys Ther</ISOAbbreviation><JournalIssue><PubDate><MedlineDate>2019 Jan-Feb</MedlineDate></PubDate></JournalIssue></Journal>
<ArticleTitle>Manual therapy</ArticleTitle><Abstract><AbstractText>No labels here.</AbstractText></Abstract>
</Article></MedlineCitation></PubmedArticle>
</PubmedArticleSet>`;

const article = (pmid: string): Article => ({
  pmid,
  title: `T${pmid}`,
  abstract: 'A',
  journal: 'J',
  year: '2020',
  authors: [],
  url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
});

describe('parsePubmedXml', () => {
  it('reads title, labelled abstract, journal, year and authors', () => {
    const [first, second] = parsePubmedXml(XML);
    expect(first).toEqual({
      pmid: '111',
      title: 'Exercise & low back pain',
      abstract:
        'BACKGROUND: Pain is common. RESULTS: Exercise reduced pain (p<0.05).',
      journal: 'Journal of Physiotherapy',
      year: '2021',
      authors: ['Silva AB', 'Souza C'],
      url: 'https://pubmed.ncbi.nlm.nih.gov/111/',
    });
    expect(second).toMatchObject({
      pmid: '222',
      journal: 'Phys Ther',
      year: '2019',
      abstract: 'No labels here.',
    });
  });
});

describe('PubMedClient', () => {
  it('searches by relevance, fetches abstracts and keeps the ranking', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({ esearchresult: { idlist: ['222', '111'] } }),
      })
      .mockResolvedValueOnce({ ok: true, text: () => Promise.resolve(XML) });
    const client = new PubMedClient({
      apiKey: 'k',
      email: 'a@b.co',
      timeoutMs: 1000,
      fetchImpl,
    });

    const articles = await client.search('low back pain', 5);

    expect(articles.map((a) => a.pmid)).toEqual(['222', '111']);
    const [[firstUrl]] = fetchImpl.mock.calls as [[string]];
    const searchUrl = new URL(firstUrl);
    expect(searchUrl.pathname).toMatch(/esearch\.fcgi$/);
    expect(Object.fromEntries(searchUrl.searchParams)).toMatchObject({
      db: 'pubmed',
      term: 'low back pain',
      retmax: '5',
      sort: 'relevance',
      api_key: 'k',
      email: 'a@b.co',
    });
  });

  it('skips the fetch when nothing is found and reports HTTP errors', async () => {
    const empty = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ esearchresult: { idlist: [] } }),
    });
    await expect(
      new PubMedClient({ timeoutMs: 1000, fetchImpl: empty }).search('x', 5),
    ).resolves.toEqual([]);
    expect(empty).toHaveBeenCalledTimes(1);

    const failing = jest.fn().mockResolvedValue({ ok: false, status: 429 });
    await expect(
      new PubMedClient({ timeoutMs: 1000, fetchImpl: failing }).search('x', 5),
    ).rejects.toThrow('PubMed respondeu 429');
  });
});

describe('groundedAnswer', () => {
  it('keeps only claims backed by returned articles', () => {
    const result = groundedAnswer(
      {
        summary:
          'Exercício ajuda (PMID 111). Outro estudo [PMID: 999] discorda.',
        points: [
          { text: 'Reduz dor.', pmids: ['111', '999'] },
          { text: 'Inventado.', pmids: ['999'] },
          { text: '', pmids: ['111'] },
          { text: 'Sem fonte.' },
        ],
      },
      [article('111')],
    );
    expect(result.summary).toBe(
      'Exercício ajuda (PMID 111). Outro estudo discorda.',
    );
    expect(result.points).toEqual([{ text: 'Reduz dor.', pmids: ['111'] }]);
  });
});

describe('EvidenceService', () => {
  const user = { id: 'u-ana', role: 'professional' } as AuthenticatedUser;

  function setUp(search: jest.Mock) {
    const requests: AiRequest[] = [];
    const gateway = {
      complete: jest.fn((_ctx: unknown, request: AiRequest) => {
        requests.push(request);
        return Promise.resolve({
          text:
            request.task === 'evidence.query'
              ? '{"query": "low back pain [PACIENTE_1] exercise"}'
              : '{"summary": "Ok.", "points": [{"text": "Ajuda.", "pmids": ["111"]}]}',
          model: 'm',
          inputTokens: 1,
          outputTokens: 1,
        });
      }),
    };
    const dataSource = {
      manager: { findOne: jest.fn().mockResolvedValue({ id: 'pro-ana' }) },
    } as unknown as DataSource;
    const references = {
      patient: jest.fn().mockResolvedValue({
        id: 'pat-1',
        firstName: 'Carla',
        lastName: 'Mendes',
      }),
    } as unknown as ClinicReferences;
    const service = new EvidenceService(
      gateway as unknown as AiGatewayService,
      { name: 'test', search },
      references,
      dataSource,
    );
    return { service, requests };
  }

  it('builds the search from redacted text and cites only returned articles', async () => {
    const search = jest.fn().mockResolvedValue([article('111')]);
    const { service, requests } = setUp(search);

    const result = await service.find('c', user, {
      patientId: 'pat-1',
      question: 'Carla Mendes tem lombalgia: exercício ajuda?',
    });

    expect(JSON.stringify(requests)).not.toMatch(/carla|mendes/i);
    expect(search).toHaveBeenCalledWith('low back pain exercise', 5);
    expect(result).toMatchObject({
      query: 'low back pain exercise',
      points: [{ text: 'Ajuda.', pmids: ['111'] }],
    });
  });

  it('answers without calling the AI again when PubMed finds nothing', async () => {
    const { service, requests } = setUp(jest.fn().mockResolvedValue([]));
    const result = await service.find('c', user, {
      patientId: 'pat-1',
      question: 'x',
    });
    expect(result.points).toEqual([]);
    expect(requests.map((r) => r.task)).toEqual(['evidence.query']);
  });

  it('reports PubMed being down as 503', async () => {
    const { service } = setUp(
      jest
        .fn()
        .mockRejectedValue(
          new AiProviderError('PubMed respondeu 503', true, 503),
        ),
    );
    await expect(
      service.find('c', user, { patientId: 'pat-1', question: 'x' }),
    ).rejects.toEqual(expect.any(ServiceUnavailableException));
  });
});
