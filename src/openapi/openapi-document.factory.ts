import { INestApplication, Injectable, Type } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import {
  DocumentBuilder,
  OpenAPIObject,
  OperationObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { ROLES_KEY } from '../shared/decorators/roles.decorator';
import { ClinicMembershipGuard } from '../shared/guards/clinic-membership.guard';
import { JwtAuthGuard } from '../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../shared/guards/roles.guard';
import type { UserRole } from '../modules/auth/entities/user.entity';

/** Name of the bearer scheme declared in `components.securitySchemes`. */
export const BEARER_SCHEME = 'jwt';

/** Version of the HTTP contract (not the package). */
export const API_VERSION = '1.0';

const HTTP_METHODS = [
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
] as const;

/** What the guards on one handler require from the caller. */
export interface RouteAccess {
  authenticated: boolean;
  clinicMember: boolean;
  roles: UserRole[];
}

/**
 * Builds the OpenAPI document from the running application. Security and
 * access notes come from the same guard and `@Roles` metadata Nest enforces,
 * so a new controller is documented correctly without extra decorators and the
 * spec cannot claim a route is public while its guard says otherwise.
 */
@Injectable()
export class OpenApiDocumentFactory {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  create(app: INestApplication): OpenAPIObject {
    const config = new DocumentBuilder()
      .setTitle('controlador_agendas API')
      .setDescription(
        'API da controlador_agendas: clínicas, agenda com disponibilidade e feriados, ' +
          'pacotes de sessões, prontuário SOAP e assistente clínico. ' +
          'Rotas protegidas exigem `Authorization: Bearer <token>` obtido em ' +
          '`POST /auth/login`; rotas sob `/clinics/{clinicId}` exigem que o ' +
          'usuário pertença à clínica.',
      )
      .setVersion(API_VERSION)
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        BEARER_SCHEME,
      )
      .build();

    const document = SwaggerModule.createDocument(app, config, {
      operationIdFactory: (controller, method) => `${controller}_${method}`,
    });

    const access = this.routeAccess();
    for (const pathItem of Object.values(document.paths)) {
      for (const method of HTTP_METHODS) {
        const operation = pathItem[method];
        if (!operation) continue;
        const route = access.get(operation.operationId ?? '');
        if (route) describeAccess(operation, route);
        if (!operation.tags?.length) {
          operation.tags = [fallbackTag(operation.operationId)];
        }
      }
    }

    return document;
  }

  /** Access requirements of every controller handler, by operationId. */
  routeAccess(): Map<string, RouteAccess> {
    const result = new Map<string, RouteAccess>();

    for (const wrapper of this.discovery.getControllers()) {
      const controller = wrapper.metatype as Type | undefined;
      if (!controller || !wrapper.instance) continue;
      const prototype = Object.getPrototypeOf(wrapper.instance) as object;

      for (const name of this.scanner.getAllMethodNames(prototype)) {
        const handler = (prototype as Record<string, unknown>)[name];
        if (typeof handler !== 'function') continue;

        const guards = [...guardsOf(controller), ...guardsOf(handler)];
        const roles =
          this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
            handler,
            controller,
          ]) ?? [];

        result.set(`${controller.name}_${name}`, {
          authenticated: guards.includes(JwtAuthGuard),
          clinicMember: guards.includes(ClinicMembershipGuard),
          roles: guards.includes(RolesGuard) ? roles : [],
        });
      }
    }

    return result;
  }
}

function guardsOf(target: object): unknown[] {
  return (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[]) ?? [];
}

/** Operation plus the `x-roles` extension this factory adds. */
type DocumentedOperation = OperationObject & { 'x-roles'?: UserRole[] };

function describeAccess(
  operation: DocumentedOperation,
  route: RouteAccess,
): void {
  if (!route.authenticated) {
    operation.security = [];
    return;
  }

  operation.security = [{ [BEARER_SCHEME]: [] }];
  operation.responses['401'] ??= {
    description: 'Token ausente, inválido ou expirado.',
  };

  const forbidden: string[] = [];
  if (route.clinicMember) forbidden.push('o usuário não pertence à clínica');
  if (route.roles.length) {
    forbidden.push(`o papel não é ${route.roles.join(', ')}`);
    operation['x-roles'] = route.roles;
  }
  if (forbidden.length) {
    operation.responses['403'] ??= {
      description: `Acesso negado quando ${forbidden.join(' ou ')}.`,
    };
  }

  if (route.roles.length) {
    const note = `Papéis: ${route.roles.join(', ')} (admin sempre pode).`;
    operation.description = operation.description
      ? `${operation.description}\n\n${note}`
      : note;
  }
}

/** `PatientsController_findAll` → `Patients` for untagged controllers. */
function fallbackTag(operationId: string | undefined): string {
  const controller = (operationId ?? 'Default').split('_')[0];
  return controller.replace(/Controller$/, '') || 'Default';
}
