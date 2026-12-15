import { createMock, DeepMocked } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import { ISubmittableResult } from '@polkadot/types/types';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { PolymeshError } from '@polymeshassociation/polymesh-sdk/base/PolymeshError';
import { ErrorCode, TransactionPayload } from '@polymeshassociation/polymesh-sdk/types';
import { when } from 'jest-when';

import { AddressName } from '~/common/utils/amqp';
import { mockPolymeshLoggerProvider } from '~/logger/mock-polymesh-logger';
import { PolymeshLogger } from '~/logger/polymesh-logger.service';
import { MessageService } from '~/message/common/message.service';
import { OfflineSignatureModel } from '~/offline-signer/models/offline-signature.model';
import { OfflineTxModel, OfflineTxStatus } from '~/offline-submitter/models/offline-tx.model';
import { OfflineSubmitterService } from '~/offline-submitter/offline-submitter.service';
import { OfflineTxRepo } from '~/offline-submitter/repos/offline-tx.repo';
import { PolymeshService } from '~/polymesh/polymesh.service';
import { testValues } from '~/test-utils/consts';
import { mockPolymeshServiceProvider } from '~/test-utils/mocks';
import { mockMessageServiceProvider, mockOfflineTxRepoProvider } from '~/test-utils/service-mocks';
import transactionsConfig from '~/transactions/config/transactions.config';

const { offlineTx } = testValues;

describe('OfflineSubmitterService', () => {
  let service: OfflineSubmitterService;
  let mockRepo: DeepMocked<OfflineTxRepo>;
  let mockMessageService: DeepMocked<MessageService>;
  let mockPolymeshService: DeepMocked<PolymeshService>;
  let offlineModel: OfflineTxModel;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OfflineSubmitterService,
        mockMessageServiceProvider,
        mockOfflineTxRepoProvider,
        mockPolymeshServiceProvider,
        mockPolymeshLoggerProvider,
        { provide: transactionsConfig.KEY, useValue: { offlineSubmitWatchTimeout: 50000 } },
      ],
    }).compile();

    mockRepo = module.get<typeof mockRepo>(OfflineTxRepo);
    mockMessageService = module.get<typeof mockMessageService>(MessageService);
    mockPolymeshService = module.get<typeof mockPolymeshService>(PolymeshService);
    service = module.get<OfflineSubmitterService>(OfflineSubmitterService);

    offlineModel = new OfflineTxModel({
      id: 'someId',
      payload: {} as TransactionPayload,
      status: OfflineTxStatus.Signed,
      signature: '0x01',
      nonce: 1,
      address: 'someAddress',
    });
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('constructor', () => {
    it('should have subscribed to the required topics', () => {
      expect(mockMessageService.registerListener).toHaveBeenCalledWith(
        AddressName.Signatures,
        expect.any(Function),
        expect.any(Function)
      );
    });

    it('should log an error when the listener cannot be registered', async () => {
      const error = new Error('connection refused');
      const logger = mockPolymeshLoggerProvider.useValue;
      mockMessageService.registerListener.mockRejectedValueOnce(error);

      const failedService = new OfflineSubmitterService(
        mockMessageService,
        mockPolymeshService,
        mockRepo,
        logger as unknown as PolymeshLogger,
        {
          legitimacySecret: 'someSecret',
          submitWatchTimeout: undefined,
          offlineSubmitWatchTimeout: undefined,
        }
      );
      await new Promise(process.nextTick);

      expect(failedService).toBeDefined();
      expect(logger.error).toHaveBeenCalledWith(
        'failed to register the "Signatures" listener',
        error.stack
      );
    });
  });
  describe('method: submit', () => {
    const signatureModel = new OfflineSignatureModel({
      id: 'someId',
      signature: '0x01',
      payload: offlineTx.payload,
    });
    it('should submit the transaction, update the DB, and publish events', async () => {
      when(mockRepo.createTx).mockResolvedValue(offlineModel);

      const networkMock = createMock<typeof mockPolymeshService.polymeshApi.network>();
      networkMock.submitTransaction.mockResolvedValue({
        blockHash: '0x02',
        transactionHash: '0x03',
        transactionIndex: new BigNumber(1),
        result: 'someResult' as unknown as ISubmittableResult,
      });

      mockPolymeshService.polymeshApi.network = networkMock;

      await service.submit(signatureModel);

      expect(networkMock.submitTransaction).toHaveBeenCalledWith(offlineModel.payload, '0x01', {
        watchTimeout: 50000,
      });
      expect(mockRepo.updateTx).toHaveBeenCalledWith(
        'someId',
        expect.objectContaining({
          blockHash: '0x02',
          id: 'someId',
          payload: {},
          status: 'Finalized',
          txHash: '0x03',
          txIndex: '1',
        })
      );
      expect(mockMessageService.sendMessage).toHaveBeenCalledWith(
        AddressName.Finalizations,
        expect.objectContaining({
          blockHash: '0x02',
          transactionHash: '0x03',
          transactionIndex: '1',
        })
      );
    });

    describe('when the submission fails', () => {
      const failWith = (error: unknown): void => {
        when(mockRepo.createTx).mockResolvedValue(offlineModel);
        mockRepo.updateTx.mockClear();
        mockMessageService.sendMessage.mockClear();

        const networkMock = createMock<typeof mockPolymeshService.polymeshApi.network>();
        networkMock.submitTransaction.mockRejectedValue(error);
        mockPolymeshService.polymeshApi.network = networkMock;
      };

      it.each([
        [
          'the node refuses it, as wrapped by the SDK',
          new PolymeshError({
            code: ErrorCode.UnexpectedError,
            message: '1010: Invalid Transaction: Transaction has a bad signature',
            data: { rpcCode: 1010 },
          }),
          OfflineTxStatus.Failed,
        ],
        [
          'the node refuses it, as a raw RpcError',
          new Error('1010: Invalid Transaction: Transaction has a bad signature'),
          OfflineTxStatus.Failed,
        ],
        [
          'it reverts on chain',
          new PolymeshError({
            code: ErrorCode.TransactionReverted,
            message: 'balances.Insufficient',
          }),
          OfflineTxStatus.Reverted,
        ],
      ])(
        'should mark it %s with its status and not publish a finalization',
        async (_, error, status) => {
          failWith(error);

          await expect(service.submit(signatureModel)).resolves.toBeUndefined();

          expect(mockRepo.updateTx).toHaveBeenCalledWith(
            'someId',
            expect.objectContaining({ id: 'someId', status })
          );
          expect(mockMessageService.sendMessage).not.toHaveBeenCalled();
        }
      );

      it.each([
        [
          'a refusal as temporarily banned (1012), which may be in flight',
          new PolymeshError({
            code: ErrorCode.UnexpectedError,
            message: '1012: Transaction is temporarily banned',
            data: { rpcCode: 1012 },
          }),
        ],
        [
          'a refusal as already imported (1013), which may be in flight',
          new PolymeshError({
            code: ErrorCode.UnexpectedError,
            message: '1013: Transaction Already Imported',
            data: { rpcCode: 1013 },
          }),
        ],
        [
          'a connection drop the SDK wraps',
          new PolymeshError({
            code: ErrorCode.UnexpectedError,
            message: 'The WebSocket connection was closed',
            data: { rpcCode: undefined },
          }),
        ],
        [
          'a timeout',
          new PolymeshError({
            code: ErrorCode.TransactionTimeout,
            message: 'not found in a finalized block',
            data: { transactionHash: '0x03' },
          }),
        ],
        [
          'a raw connection error',
          Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
        ],
      ])('should leave the transaction as it was and rethrow on %s', async (_, error) => {
        failWith(error);

        await expect(service.submit(signatureModel)).rejects.toBe(error);

        expect(mockRepo.updateTx).not.toHaveBeenCalled();
        expect(mockMessageService.sendMessage).not.toHaveBeenCalled();
      });

      it('should log the hash of a transaction that timed out', async () => {
        const logger = mockPolymeshLoggerProvider.useValue;
        failWith(
          new PolymeshError({
            code: ErrorCode.TransactionTimeout,
            message: 'not found in a finalized block',
            data: { transactionHash: '0x03' },
          })
        );

        await expect(service.submit(signatureModel)).rejects.toThrow();

        expect(logger.error).toHaveBeenCalledWith(
          'transaction submission failed: someId (hash 0x03) - not found in a finalized block',
          expect.anything()
        );
      });
    });
  });
});
