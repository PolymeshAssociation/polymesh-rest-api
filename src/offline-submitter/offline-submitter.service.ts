import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@polymeshassociation/polymesh-sdk/types';
import { isPolymeshError } from '@polymeshassociation/polymesh-sdk/utils';

import { AddressName, QueueName } from '~/common/utils/amqp';
import { PolymeshLogger } from '~/logger/polymesh-logger.service';
import { MessageService } from '~/message/common/message.service';
import { OfflineSignatureModel } from '~/offline-signer/models/offline-signature.model';
import { OfflineTxModel, OfflineTxStatus } from '~/offline-submitter/models/offline-tx.model';
import { OfflineTxRepo } from '~/offline-submitter/repos/offline-tx.repo';
import { PolymeshService } from '~/polymesh/polymesh.service';
import { isNodeRejection } from '~/transactions/transactions.util';

/**
 * Forwards a transaction payload and signature to the chain
 */
@Injectable()
export class OfflineSubmitterService {
  constructor(
    private readonly messageService: MessageService,
    private readonly polymeshService: PolymeshService,
    private readonly offlineTxRepo: OfflineTxRepo,
    private readonly logger: PolymeshLogger
  ) {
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
        signature
      );
    } catch (error) {
      const status = getTerminalStatus(error);
      const { message, stack } = (error ?? {}) as Error;

      if (!status) {
        // e.g. a dropped connection: whether the transaction was sent is unknown, so the message is rejected as before
        this.logger.error(`transaction submission failed: ${id} - ${message}`, stack);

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
 * The status of a transaction whose submission failed in a way that retrying cannot change, if it did
 *
 * - the node refused it (e.g. a bad signature or a stale nonce), so it was never included in a block
 * - it was included in a block but failed on chain. The SDK does not give its hash or block for this
 */
function getTerminalStatus(error: unknown): OfflineTxStatus | undefined {
  if (isNodeRejection(error)) {
    return OfflineTxStatus.Failed;
  }

  if (isPolymeshError(error) && error.code === ErrorCode.TransactionReverted) {
    return OfflineTxStatus.Reverted;
  }

  return undefined;
}
