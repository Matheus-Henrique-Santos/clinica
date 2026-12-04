import type { ObjectLiteral, Repository } from 'typeorm';

export type QueryBuilderMock = {
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  getOne: jest.Mock;
  getMany: jest.Mock;
};

export type RepositoryMock<T extends ObjectLiteral> = {
  [
    K in
      | 'find'
      | 'findOne'
      | 'create'
      | 'save'
      | 'remove'
      | 'update'
      | 'count'
      | 'createQueryBuilder'
  ]: jest.Mock;
} & { queryBuilder: QueryBuilderMock; __entity?: T };

/**
 * In-memory stand-in for a TypeORM repository. `create` echoes its input and
 * `save` resolves with the entity plus a generated id, which is enough for
 * service-level unit tests; persistence behaviour is covered by e2e tests.
 */
export function createRepositoryMock<
  T extends ObjectLiteral,
>(): RepositoryMock<T> {
  const queryBuilder: QueryBuilderMock = {
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    getOne: jest.fn().mockResolvedValue(null),
    getMany: jest.fn().mockResolvedValue([]),
  };
  queryBuilder.where.mockReturnValue(queryBuilder);
  queryBuilder.andWhere.mockReturnValue(queryBuilder);
  queryBuilder.orderBy.mockReturnValue(queryBuilder);

  let sequence = 0;

  return {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((input: Partial<T>) => ({ ...input })),
    save: jest.fn((entity: Partial<T> & { id?: string }) =>
      Promise.resolve({ ...entity, id: entity.id ?? `id-${++sequence}` }),
    ),
    remove: jest.fn((entity: T) => Promise.resolve(entity)),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    count: jest.fn().mockResolvedValue(0),
    createQueryBuilder: jest.fn(() => queryBuilder),
    queryBuilder,
  };
}

export function asRepository<T extends ObjectLiteral>(
  mock: RepositoryMock<T>,
): Repository<T> {
  return mock as unknown as Repository<T>;
}
