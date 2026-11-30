import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ApiKeyModel } from '~/auth/models/api-key.model';
import { ApiKeyRepo } from '~/auth/repos/api-key.repo';
import { AppNotFoundError } from '~/common/errors';
import { generateBase64Secret, hashSecret } from '~/common/utils';
import { ApiKey } from '~/datastore/postgres/entities/api-key.entity';
import { UserModel } from '~/users/model/user.model';

@Injectable()
export class PostgresApiKeyRepo implements ApiKeyRepo {
  constructor(@InjectRepository(ApiKey) private readonly apiKeyRepo: Repository<ApiKey>) {}

  public async createApiKey(user: UserModel): Promise<ApiKeyModel> {
    const secret = await generateBase64Secret(32);
    const key = this.apiKeyRepo.create({ secretHash: hashSecret(secret), user });
    await this.apiKeyRepo.save(key);

    return new ApiKeyModel({ secret, userId: key.user.id });
  }

  public async getUserByApiKey(secret: string): Promise<UserModel> {
    const key = await this.apiKeyRepo.findOneBy({ secretHash: hashSecret(secret) });
    if (!key) {
      throw new AppNotFoundError('*REDACTED*', ApiKeyRepo.type);
    }
    return key.user;
  }

  public async deleteApiKey(apiKey: string): Promise<void> {
    await this.apiKeyRepo.delete({ secretHash: hashSecret(apiKey) });
  }
}
