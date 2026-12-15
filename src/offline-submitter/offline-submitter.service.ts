import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { ErrorCode } from '@polymeshassociation/polymesh-sdk/types';
import { isPolymeshError } from '@polymeshassociation/polymesh-sdk/utils';

import { AddressName, QueueName } from '~/common/utils/amqp';
import { PolymeshLogger } from '~/logger/polymesh-logger.service';
import { MessageService } from '~/message/common/message.service';
import { OfflineSignatureModel } from '~/offline-signer/models/offline-signature.model';
import { OfflineTxModel, OfflineTxStatus } from '~/offline-submitter/models/offline-tx.model';
import { OfflineTxRepo } from '~/offline-submitter/repos/offline-tx.repo';
import { PolymeshService } from '~/polymesh/polymesh.service';
import transactionsConfig from '~/transactions/config/transactions.config';
import { isFinalNodeRejection } from '~/transactions/transactions.util';

/**
 * Forwards a transaction payload and signature to the chain
 */
@Injectable()
export class OfflineSubmitterService {
  private readonly watchTimeout?: number;

  constructor(
    private readonly messageService: MessageService,
    private readonly polymeshService: PolymeshService,
    private readonly offlineTxRepo: OfflineTxRepo,
    private readonly logger: PolymeshLogger,
    @Inject(transactionsConfig.KEY) config: ConfigType<typeof transactionsConfig>
  ) {
    this.watchTimeout = config.offlineSubmitWatchTimeout;

    this.logger.setContext(OfflineSubmitterService.name);
    this.messageService
      .registerListener(
        QueueName.Signatures,
        /* istanbul ignore next */
        msg => this.submit(msg),
        OfflineSignatureModel
      )
      .catch(error =>
        this.logger.error('failed to register the "Signatures" listener', (error as Error)?.stack)
      );
  }

  /**
   * @note this assumes the tx request has already been recorded
   */
  public async submit(body: OfflineSignatureModel): Promise<void> {
    const { id, signature, payload } = body;
    const { address, nonce: rawNonce } = payload.payload;
    const nonce = Number.parseInt(rawNonce, 16);
    this.logger.debug(`received signature for: ${id}`);

    const transaction = await this.offlineTxRepo.createTx({
      id,
      payload,
      status: OfflineTxStatus.Signed,
      signature,
      address,
      nonce,
    });

    this.logger.log(`submitting transaction: ${id}`);
    let result;
    try {
      result = await this.polymeshService.polymeshApi.network.submitTransaction(
        transaction.payload,
        signature,
        // a connection that drops after the node accepted the transaction would otherwise leave the message unsettled
        { watchTimeout: this.watchTimeout }
      );
    } catch (error) {
      const status = getTerminalStatus(error);
      const { message, stack } = (error ?? {}) as Error;

      if (!status) {
        // e.g. a dropped connection or a timeout: the transaction may still be included, so its row stays `Signed`
        this.logger.error(
          `transaction submission failed: ${id}${describeHash(error)} - ${message}`,
          stack
        );

        throw error;
      }

      this.logger.error(`transaction ${status.toLowerCase()}: ${id} - ${message}`, stack);

      transaction.status = status;
      await this.updateTransaction(transaction);

      return;
    }
    this.logger.log(`transaction finalized: ${id}`);

    const resultData = JSON.parse(JSON.stringify(result)); // make sure its serializes properly

    const finalizationMsg = {
      ...resultData,
      id,
      address,
      nonce,
    };

    await this.messageService.sendMessage(AddressName.Finalizations, finalizationMsg);

    transaction.blockHash = result.blockHash;
    transaction.txIndex = result.transactionIndex.toString();
    transaction.txHash = result.transactionHash;
    transaction.status = OfflineTxStatus.Finalized;
    await this.updateTransaction(transaction);
  }

  private async updateTransaction(tx: OfflineTxModel): Promise<void> {
    this.logger.debug(`updating transaction: ${tx.id} - ${tx.status}`);
    await this.offlineTxRepo.updateTx(tx.id, tx);
    this.logger.debug(`transaction updated: ${tx.id} - ${tx.status}`);
  }
}

/**
 * The hash the SDK gives with a timeout, to look the transaction up by, as text to add to a log line
 */
function describeHash(error: unknown): string {
  const transactionHash = isPolymeshError(error) ? error.data?.transactionHash : undefined;

  return typeof transactionHash === 'string' ? ` (hash ${transactionHash})` : '';
}

/**
 * The status of a transaction whose submission failed in a way that retrying cannot change, if it did
 *
 * - the node refused it (e.g. a bad signature or a stale nonce), so it was never included in a block. A refusal that
 *   says it may already be in flight does not count
 * - it was included in a block but failed on chain. The SDK does not give its hash or block for this
 */
function getTerminalStatus(error: unknown): OfflineTxStatus | undefined {
  if (isFinalNodeRejection(error)) {
    return OfflineTxStatus.Failed;
  }

  if (isPolymeshError(error) && error.code === ErrorCode.TransactionReverted) {
    return OfflineTxStatus.Reverted;
  }

  return undefined;
}
