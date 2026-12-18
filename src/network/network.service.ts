import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { ProtocolFees } from '@polymeshassociation/polymesh-sdk/api/client/types';
import { Account, ExtrinsicDataWithFees, TxTag } from '@polymeshassociation/polymesh-sdk/types';

import { AppValidationError } from '~/common/errors';
import { PolymeshLogger } from '~/logger/polymesh-logger.service';
import { MiddlewareMetadataModel } from '~/network/models/middleware-metadata.model';
import { NetworkPropertiesModel } from '~/network/models/network-properties.model';
import { PolymeshService } from '~/polymesh/polymesh.service';
import transactionsConfig from '~/transactions/config/transactions.config';
import { TransactionDto } from '~/transactions/dto/transaction.dto';
import { SubmitResultModel } from '~/transactions/models/submit-result.model';
import { getPayloadDecodeFailure, handleSdkError } from '~/transactions/transactions.util';

@Injectable()
export class NetworkService {
  private readonly submitWatchTimeout?: number;

  constructor(
    private readonly polymeshService: PolymeshService,
    private readonly logger: PolymeshLogger,
    @Inject(transactionsConfig.KEY) config: ConfigType<typeof transactionsConfig>
  ) {
    this.submitWatchTimeout = config.submitWatchTimeout;

    this.logger.setContext(NetworkService.name);
  }

  public async getNetworkProperties(): Promise<NetworkPropertiesModel> {
    return this.polymeshService.polymeshApi.network.getNetworkProperties();
  }

  public async getLatestBlock(): Promise<BigNumber> {
    return this.polymeshService.polymeshApi.network.getLatestBlock();
  }

  public getTreasuryAccount(): Account {
    return this.polymeshService.polymeshApi.network.getTreasuryAccount();
  }

  public async getTreasuryBalance(): Promise<BigNumber> {
    return this.polymeshService.polymeshApi.network.getTreasuryBalance();
  }

  public async getProtocolFees(tags: TxTag[], blockHash?: string): Promise<ProtocolFees[]> {
    const args = blockHash ? { tags, blockHash } : { tags };

    return this.polymeshService.polymeshApi.network.getProtocolFees(args);
  }

  public getTransactionByHash(hash: string): Promise<ExtrinsicDataWithFees | null> {
    // the middleware stores extrinsic hashes with their `0x` prefix and in lowercase, and matches them exactly
    return this.polymeshService.polymeshApi.network.getTransactionByHash({
      txHash: hash.toLowerCase(),
    });
  }

  public async submitTransaction(transaction: TransactionDto): Promise<SubmitResultModel> {
    const { signature, ...txPayload } = transaction;

    try {
      const result = await this.polymeshService.polymeshApi.network.submitTransaction(
        { ...txPayload, multiSig: null },
        signature,
        // bounds the wait so a connection that drops after the node accepted the transaction can't hang the request
        { watchTimeout: this.submitWatchTimeout }
      );

      return new SubmitResultModel(result);
    } catch (error) {
      const decodeFailure = getPayloadDecodeFailure(error);
      if (decodeFailure) {
        const { type, detail } = decodeFailure;

        // the detail can echo client input, so keep it on one line
        this.logger.warn(
          `failed to decode submitted transaction as ${type}: ${detail.replace(/\s+/g, ' ')}`
        );

        throw new AppValidationError(`The transaction payload could not be decoded as ${type}`);
      }

      throw handleSdkError(error);
    }
  }

  public async getMiddlewareMetadata(): Promise<MiddlewareMetadataModel | null> {
    return this.polymeshService.polymeshApi.network.getMiddlewareMetadata();
  }
}
