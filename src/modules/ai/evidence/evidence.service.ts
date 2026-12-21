import {
  BadGatewayException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Professional } from '../../professionals/entities/professional.entity';
import { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { extractJson } from '../domain/json-answer';
import {
  EVIDENCE_QUERY_PROMPT,
  EVIDENCE_SUMMARY_PROMPT,
  SOAP_KEYS,
} from '../domain/record-prompts';
import { providerFailure } from '../domain/provider-errors';
import { Redactor } from '../domain/redaction';
import { EvidenceDto } from '../dto/evidence.dto';
import { AiProviderError } from '../providers/ai-provider';
import { AiGatewayService } from '../services/ai-gateway.service';
import { Article, LITERATURE_SOURCE, LiteratureSource } from './literature';

const MAX_ARTICLES = 5;
const ABSTRACT_CHARS = 1800;

export interface EvidencePoint {
  text: string;
  pmids: string[];
}

export interface EvidenceResult {
  query: string;
  articles: Article[];
  summary: string;
  points: EvidencePoint[];
}

/**
 * Evidence panel: a PubMed search built from the (redacted) note or a
 * question, then a summary that may cite only the PMIDs actually
 * returned. Citations to anything else are dropped before answering.
 */
@Injectable()
export class EvidenceService {
  constructor(
    private readonly gateway: AiGatewayService,
    @Inject(LITERATURE_SOURCE)
    private readonly literature: LiteratureSource | null,
    private readonly references: ClinicReferences,
    private readonly dataSource: DataSource,
  ) {}

  async find(
    clinicId: string,
    user: AuthenticatedUser,
    dto: EvidenceDto,
  ): Promise<EvidenceResult> {
    if (!this.literature) {
      throw new ServiceUnavailableException(
        'Busca de evidências desativada nesta instalação',
      );
    }
    const professional = await this.dataSource.manager.findOne(Professional, {
      where: { clinicId, userId: user.id, isActive: true },
    });
    if (!professional) {
      throw new ForbiddenException(
        'A busca de evidências é para profissionais da clínica',
      );
    }
    const patient = await this.references.patient(clinicId, dto.patientId);
    const redactor = new Redactor(patient);
    const context = { clinicId, userId: user.id, patient };

    const question = dto.question?.trim();
    const note = SOAP_KEYS.map((k) => dto.fields?.[k]?.trim())
      .filter(Boolean)
      .join('\n');
    if (!question && !note) {
      throw new UnprocessableEntityException(
        'Escreva a evolução ou uma pergunta para buscar evidências',
      );
    }

    const query = await this.searchQuery(context, redactor, question, note);
    let articles: Article[];
    try {
      articles = await this.literature.search(query, MAX_ARTICLES);
    } catch (error) {
      throw error instanceof AiProviderError
        ? providerFailure(error)
        : new ServiceUnavailableException(
            'Não foi possível consultar o PubMed',
          );
    }
    if (articles.length === 0) {
      return {
        query,
        articles,
        summary: 'Nenhum artigo encontrado para esta busca no PubMed.',
        points: [],
      };
    }

    const response = await this.gateway.complete(
      { ...context, feature: EVIDENCE_SUMMARY_PROMPT.task },
      {
        task: EVIDENCE_SUMMARY_PROMPT.task,
        system: EVIDENCE_SUMMARY_PROMPT.system,
        messages: [
          {
            role: 'user',
            content: JSON.stringify({
              question: redactor.redact(question || note),
              articles: articles.map((a) => ({
                pmid: a.pmid,
                title: a.title,
                year: a.year,
                abstract: a.abstract.slice(0, ABSTRACT_CHARS),
              })),
            }),
          },
        ],
        maxTokens: 1200,
        temperature: 0.1,
      },
    );
    const answer = extractJson(response.text);
    if (!answer) {
      throw new BadGatewayException(
        'A IA respondeu em um formato inesperado. Tente de novo.',
      );
    }
    const { summary, points } = groundedAnswer(answer, articles);
    return {
      query,
      articles,
      summary: redactor.restore(summary),
      points: points.map((p) => ({ ...p, text: redactor.restore(p.text) })),
    };
  }

  /** The question (or the note) becomes English PubMed terms via the AI. */
  private async searchQuery(
    context: { clinicId: string; userId: string },
    redactor: Redactor,
    question: string | undefined,
    note: string,
  ): Promise<string> {
    const response = await this.gateway.complete(
      { ...context, feature: EVIDENCE_QUERY_PROMPT.task },
      {
        task: EVIDENCE_QUERY_PROMPT.task,
        system: EVIDENCE_QUERY_PROMPT.system,
        messages: [
          {
            role: 'user',
            content: JSON.stringify(
              question
                ? { question: redactor.redact(question) }
                : { note: redactor.redact(note) },
            ),
          },
        ],
        maxTokens: 120,
        temperature: 0,
      },
    );
    const answer = extractJson(response.text);
    const query =
      typeof answer?.query === 'string'
        ? answer.query.trim().slice(0, 300)
        : '';
    // A placeholder in the query would only add noise to the search.
    const clean = query
      .replace(/\[[A-Z]+_\d+\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) {
      throw new BadGatewayException(
        'Não foi possível montar a busca. Reformule a pergunta.',
      );
    }
    return clean;
  }
}

/**
 * Keeps only claims backed by returned articles: unknown PMIDs are removed
 * from points (and points left without any are dropped), and "PMID 123"
 * mentions of unknown articles are cut from the text.
 */
export function groundedAnswer(
  answer: Record<string, unknown>,
  articles: Article[],
): { summary: string; points: EvidencePoint[] } {
  const known = new Set(articles.map((a) => a.pmid));
  const scrub = (text: string) =>
    text
      .replace(/\[?PMIDs?:?\s*(\d+)\]?/gi, (whole, id: string) =>
        known.has(id) ? whole : '',
      )
      .replace(/\s+([.,;])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();

  const points = Array.isArray(answer.points)
    ? answer.points
        .map((p: unknown) => {
          const point = (p ?? {}) as { text?: unknown; pmids?: unknown };
          const pmids = Array.isArray(point.pmids)
            ? [
                ...new Set(
                  point.pmids.map(String).filter((id) => known.has(id)),
                ),
              ]
            : [];
          return {
            text: typeof point.text === 'string' ? scrub(point.text) : '',
            pmids,
          };
        })
        .filter((p) => p.text && p.pmids.length > 0)
        .slice(0, 6)
    : [];
  const summary =
    typeof answer.summary === 'string' ? scrub(answer.summary) : '';
  return { summary, points };
}
