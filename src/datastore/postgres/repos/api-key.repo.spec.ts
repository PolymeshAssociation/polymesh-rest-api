import { createHash } from 'node:crypto';

import { when } from 'jest-when';
import { Repository } from 'typeorm';

import { ApiKeyRepo } from '~/auth/repos/api-key.repo';
import { ApiKey } from '~/datastore/postgres/entities/api-key.entity';
import { PostgresApiKeyRepo } from '~/datastore/postgres/repos/api-keys.repo';
import { testValues } from '~/test-utils/consts';
import { MockPostgresRepository } from '~/test-utils/repo-mocks';

const { user } = testValues;

describe(`PostgresApiKeyRepo ${ApiKeyRepo.type} test suite`, () => {
  const mockRepository = new MockPostgresRepository();
  const repo = new PostgresApiKeyRepo(mockRepository as unknown as Repository<ApiKey>);
  let _id = 1;

  when(mockRepository.create).mockImplementation(({ secretHash }) => {
    when(mockRepository.findOneBy)
      .calledWith({ secretHash })
      .mockResolvedValue({ user, id: _id++ });
    return { secretHash, user };
  });

  mockRepository.delete.mockImplementation(({ secretHash }) => {
    when(mockRepository.findOneBy).calledWith({ secretHash }).mockResolvedValue(null);
  });

  ApiKeyRepo.test(repo);
});

describe('PostgresApiKeyRepo', () => {
  const secret = 'someSecret';
  const secretHash = createHash('sha256').update(secret).digest('hex');
  let mockRepository: MockPostgresRepository;
  let repo: PostgresApiKeyRepo;

  beforeEach(() => {
    mockRepository = new MockPostgresRepository();
    repo = new PostgresApiKeyRepo(mockRepository as unknown as Repository<ApiKey>);
  });

  it('should store only the hash of a new secret', async () => {
    mockRepository.create.mockImplementation(entity => entity);

    const result = await repo.createApiKey(user);

    expect(mockRepository.save).toHaveBeenCalledWith({
      secretHash: createHash('sha256').update(result.secret).digest('hex'),
      user,
    });
  });

  it('should look a key up by the hash of its secret', async () => {
    mockRepository.findOneBy.mockResolvedValue({ user });

    await repo.getUserByApiKey(secret);

    expect(mockRepository.findOneBy).toHaveBeenCalledWith({ secretHash });
  });

  it('should delete a key by the hash of its secret', async () => {
    await repo.deleteApiKey(secret);

    expect(mockRepository.delete).toHaveBeenCalledWith({ secretHash });
  });
});
