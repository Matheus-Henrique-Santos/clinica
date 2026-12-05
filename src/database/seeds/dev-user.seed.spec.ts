import { shouldSeedDevUser } from './dev-user.seed';

describe('shouldSeedDevUser', () => {
  it.each([
    [{}, true],
    [{ NODE_ENV: 'development' }, true],
    [{ NODE_ENV: 'test' }, false],
    [{ NODE_ENV: 'test', DEV_SEED_USER: 'true' }, true],
    [{ NODE_ENV: 'production' }, false],
    [{ NODE_ENV: 'production', DEV_SEED_USER: 'true' }, false],
  ])('%j → %s', (env, expected) => {
    expect(shouldSeedDevUser(env)).toBe(expected);
  });
});
