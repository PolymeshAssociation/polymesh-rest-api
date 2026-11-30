import { createMock } from '@golevelup/ts-jest';
import { ConfigService } from '@nestjs/config';

import { ApiKeyRepo } from '~/auth/repos/api-key.repo';
import { AppNotFoundError } from '~/common/errors';
import { LocalApiKeysRepo } from '~/datastore/local-store/repos/api-key.repo';
import { defaultUser } from '~/users/user.consts';

describe(`LocalApiKeyRepo ${ApiKeyRepo.type} test suite`, () => {
  const mockConfig = createMock<ConfigService>();
  const repo = new LocalApiKeysRepo(mockConfig);

  ApiKeyRepo.test(repo);
});

describe('LocalApiKeyRepo', () => {
  const config = 'ConfiguredSecret';

  it('should be configured with keys from the config service', () => {
    const mockConfig = createMock<ConfigService>();
    mockConfig.getOrThrow.mockReturnValue(config);

    const repo = new LocalApiKeysRepo(mockConfig);

    return expect(repo.getUserByApiKey(config)).resolves.toEqual(defaultUser);
  });

  it.each(['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty'])(
    'should not treat the Object.prototype property "%s" as a configured key',
    key => {
      const mockConfig = createMock<ConfigService>();
      mockConfig.getOrThrow.mockReturnValue(config);

      const repo = new LocalApiKeysRepo(mockConfig);

      return expect(repo.getUserByApiKey(key)).rejects.toThrow(AppNotFoundError);
    }
  );

  it('should not retain the secret of a configured or created key', async () => {
    const mockConfig = createMock<ConfigService>();
    mockConfig.getOrThrow.mockReturnValue(config);

    const repo = new LocalApiKeysRepo(mockConfig);
    const { secret } = await repo.createApiKey(defaultUser);

    const storedKeys = Object.keys(Reflect.get(repo, 'apiKeys'));

    expect(storedKeys).toHaveLength(2);
    expect(storedKeys).not.toContain(config);
    expect(storedKeys).not.toContain(secret);
  });

  it('should not accept the stored hash of a key as the key itself', () => {
    const mockConfig = createMock<ConfigService>();
    mockConfig.getOrThrow.mockReturnValue(config);

    const repo = new LocalApiKeysRepo(mockConfig);
    const [storedKey] = Object.keys(Reflect.get(repo, 'apiKeys'));

    return expect(repo.getUserByApiKey(storedKey)).rejects.toThrow(AppNotFoundError);
  });
});
