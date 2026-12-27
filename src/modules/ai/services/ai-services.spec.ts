import {
  BadGatewayException,
  ForbiddenException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { ClinicReferences } from '../../../shared/tenancy/clinic-references.service';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { AssistAction } from '../dto/record-assist.dto';
import {
  AiProvider,
  AiProviderError,
  AiRequest,
} from '../providers/ai-provider';
import { AiGatewayService, costMicros } from './ai-gateway.service';
import { RecordAssistantService } from './record-assistant.service';

jest.mock('../../../config', () => ({
  appConfig: () => ({
    ai: { dailyRequestsPerClinic: 2, pricePerMTok: { input: 3, output: 15 } },
  }),
}));

const user = { id: 'u-ana', role: 'professional' } as AuthenticatedUser;
const context = { clinicId: 'c', userId: 'u-ana', feature: 'record.correct' };
const request: AiRequest = {
  task: 'x',
  system: 's',
  messages: [],
  maxTokens: 10,
};

function dataSource(count = 0) {
  const manager = {
    count: jest.fn().mockResolvedValue(count),
    insert: jest.fn().mockResolvedValue(undefined),
    findOne: jest.fn().mockResolvedValue({ id: 'pro-ana', aiEnabled: true }),
  };
  const source = { manager } as unknown as DataSource;
  return Object.assign(source, { mock: manager });
}

describe('AiGatewayService', () => {
  const ok: AiProvider = {
    name: 'test',
    complete: jest.fn().mockResolvedValue({
      text: 't',
      model: 'm',
      inputTokens: 1000,
      outputTokens: 200,
    }),
  };

  it('records tokens, cost and latency of each call', async () => {
    const ds = dataSource();
    await new AiGatewayService(ok, ds).complete(context, request);
    expect(ds.mock.insert).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        clinicId: 'c',
        feature: 'record.correct',
        provider: 'test',
        inputTokens: 1000,
        outputTokens: 200,
        costMicros: String(costMicros(1000, 200, { input: 3, output: 15 })),
        success: true,
      }),
    );
    expect(costMicros(1000, 200, { input: 3, output: 15 })).toBe(6000);
  });

  it('refuses once the clinic used its daily quota', async () => {
    await expect(
      new AiGatewayService(ok, dataSource(2)).complete(context, request),
    ).rejects.toEqual(expect.any(HttpException));
  });

  it('logs failures and answers 503 without leaking provider details', async () => {
    const ds = dataSource();
    const failing: AiProvider = {
      name: 'test',
      complete: jest
        .fn()
        .mockRejectedValue(
          new AiProviderError('Provedor de IA respondeu 503', true, 503),
        ),
    };
    await expect(
      new AiGatewayService(failing, ds).complete(context, request),
    ).rejects.toEqual(expect.any(ServiceUnavailableException));
    expect(ds.mock.insert).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        success: false,
        error: 'Provedor de IA respondeu 503',
      }),
    );
  });

  it('keeps the provider error when its usage row cannot be written, and logs it', async () => {
    const ds = dataSource();
    ds.mock.insert.mockRejectedValue(new Error('deadlock detected'));
    const failing: AiProvider = {
      name: 'test',
      complete: jest
        .fn()
        .mockRejectedValue(
          new AiProviderError('Provedor de IA respondeu 503', true, 503),
        ),
    };
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    try {
      await expect(
        new AiGatewayService(failing, ds).complete(context, request),
      ).rejects.toEqual(expect.any(ServiceUnavailableException));
      expect(log).toHaveBeenCalledWith(
        'Uso da IA não registrado (clínica c, recurso record.correct, modelo desconhecido): deadlock detected',
      );
    } finally {
      log.mockRestore();
    }
  });

  it('logs and fails a successful call whose usage row cannot be written', async () => {
    const ds = dataSource();
    const lost = new Error('Connection terminated unexpectedly');
    ds.mock.insert.mockRejectedValue(lost);
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    try {
      // The spend cap would not see this call: answered as ours (500).
      await expect(
        new AiGatewayService(ok, ds).complete(context, request),
      ).rejects.toBe(lost);
      expect(log).toHaveBeenCalledWith(
        expect.stringMatching(
          /^Uso da IA não registrado \(clínica c, recurso record\.correct, modelo m\): Connection terminated/,
        ),
      );
    } finally {
      log.mockRestore();
    }
  });

  it('sends nothing without the clinic consent or when the patient refused', async () => {
    const complete = jest.fn();
    const provider: AiProvider = { name: 'test', complete };

    const off = dataSource();
    off.mock.findOne.mockResolvedValue({ id: 'c', aiEnabled: false });
    await expect(
      new AiGatewayService(provider, off).complete(context, request),
    ).rejects.toEqual(expect.any(ForbiddenException));

    await expect(
      new AiGatewayService(provider, dataSource()).complete(
        { ...context, patient: { aiOptOut: true } },
        request,
      ),
    ).rejects.toThrow(/O paciente não autorizou o uso de IA/);
    expect(complete).not.toHaveBeenCalled();
  });

  it('is unavailable when no provider is configured', async () => {
    const gateway = new AiGatewayService(null, dataSource());
    expect(gateway.enabled).toBe(false);
    await expect(gateway.complete(context, request)).rejects.toEqual(
      expect.any(ServiceUnavailableException),
    );
  });
});

describe('RecordAssistantService', () => {
  const patient = { id: 'pat-1', firstName: 'Carla', lastName: 'Mendes' };

  function setUp(
    answer: string,
    professional: object | null = { id: 'pro-ana' },
  ) {
    const ds = dataSource();
    ds.mock.findOne.mockResolvedValue(professional);
    const gateway = {
      complete: jest.fn().mockResolvedValue({
        text: answer,
        model: 'm',
        inputTokens: 1,
        outputTokens: 1,
      }),
    };
    const references = { patient: jest.fn().mockResolvedValue(patient) };
    const service = new RecordAssistantService(
      gateway as unknown as AiGatewayService,
      references as unknown as ClinicReferences,
      ds,
    );
    return { service, gateway };
  }

  it('sends only redacted text and restores exactly what was written', async () => {
    const { service, gateway } = setUp(
      '{"fields": {"subjective": "[PACIENTE_1] relata melhora, tel [TELEFONE_1]."}}',
    );
    const result = await service.assist('c', user, {
      action: AssistAction.CORRECT,
      patientId: 'pat-1',
      fields: { subjective: 'carla mendes relata melhora, tel 11 98888-7777' },
    });

    const sent = (gateway.complete.mock.calls[0] as [unknown, AiRequest])[1]
      .messages[0].content;
    expect(sent).not.toMatch(/carla|mendes|98888/i);
    expect(sent).toContain('[PACIENTE_1]');
    expect(result.fields).toEqual({
      subjective: 'carla mendes relata melhora, tel 11 98888-7777.',
    });
  });

  it('never lets a correction add fields that were not sent', async () => {
    const { service } = setUp(
      '{"fields": {"subjective": "Ok.", "plan": "Inventado."}}',
    );
    const result = await service.assist('c', user, {
      action: AssistAction.CORRECT,
      patientId: 'pat-1',
      fields: { subjective: 'ok' },
    });
    expect(result.fields).toEqual({ subjective: 'Ok.' });
  });

  it('returns at most five suggestions', async () => {
    const { service } = setUp(
      JSON.stringify({ suggestions: ['a', 'b', 'c', 'd', 'e', 'f', 7] }),
    );
    const result = await service.assist('c', user, {
      action: AssistAction.SUGGEST,
      patientId: 'pat-1',
      fields: { plan: 'x' },
    });
    expect(result.suggestions).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('reports an unreadable answer as 502', async () => {
    const { service } = setUp('Desculpe, não posso.');
    await expect(
      service.assist('c', user, {
        action: AssistAction.SOAP,
        patientId: 'pat-1',
        text: 'sessão boa',
      }),
    ).rejects.toEqual(expect.any(BadGatewayException));
  });

  it('is only for professionals of the clinic', async () => {
    const { service, gateway } = setUp('{}', null);
    await expect(
      service.assist('c', user, {
        action: AssistAction.SOAP,
        patientId: 'pat-1',
        text: 'x',
      }),
    ).rejects.toEqual(expect.any(ForbiddenException));
    expect(gateway.complete).not.toHaveBeenCalled();
  });
});
