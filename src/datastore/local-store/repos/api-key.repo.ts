import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { parseApiKeysConfig } from '~/auth/auth.utils';
import { ApiKeyModel } from '~/auth/models/api-key.model';
import { ApiKeyRepo } from '~/auth/repos/api-key.repo';
import { AppNotFoundError } from '~/common/errors';
import { generateBase64Secret, hashSecret } from '~/common/utils';
import { UserModel } from '~/users/model/user.model';
import { defaultUser } from '~/users/user.consts';

@Injectable()
export class LocalApiKeysRepo implements ApiKeyRepo {
  /** keyed by the hash of each secret */
  private apiKeys: Record<string, UserModel> = Object.create(null);

  constructor(readonly config: ConfigService) {
    const givenApiKeys = config.getOrThrow<string>('API_KEYS');
    const apiKeys = parseApiKeysConfig(givenApiKeys);
    apiKeys.forEach(key => {
      this.apiKeys[hashSecret(key)] = defaultUser;
    });
  }

  public getUserByApiKey(apiKey: string): Promise<UserModel> {
    const user = this.apiKeys[hashSecret(apiKey)];
    if (!user) {
      return Promise.reject(new AppNotFoundError('*REDACTED*', ApiKeyRepo.type));
    }

    return Promise.resolve(user);
  }

  public deleteApiKey(apiKey: string): Promise<void> {
    delete this.apiKeys[hashSecret(apiKey)];

    return Promise.resolve();
  }

  public async createApiKey(user: UserModel): Promise<ApiKeyModel> {
    const secret = await generateBase64Secret(32);

    this.apiKeys[hashSecret(secret)] = user;

    return { userId: user.id, secret };
  }
}
