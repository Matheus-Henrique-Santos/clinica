import { shouldSeedDemo } from './demo.seed';

describe('shouldSeedDemo', () => {
  it.each([
    [{}, true],
    [{ NODE_ENV: 'development' }, true],
    [{ NODE_ENV: 'test' }, true],
    [{ NODE_ENV: 'production' }, false],
    [{ NODE_ENV: 'production', DEV_SEED_USER: 'true' }, false],
  ])('%j → %s', (env, expected) => {
    expect(shouldSeedDemo(env)).toBe(expected);
  });
});
