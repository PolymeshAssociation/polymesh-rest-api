/* eslint-disable import/first */
const mockHexStripPrefix = jest.fn().mockImplementation(params => params);

import { Test, TestingModule } from '@nestjs/testing';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { PolymeshError } from '@polymeshassociation/polymesh-sdk/base/PolymeshError';
import { ErrorCode, TxTags } from '@polymeshassociation/polymesh-sdk/types';

import { AppInternalError, AppValidationError } from '~/common/errors';
import { mockPolymeshLoggerProvider } from '~/logger/mock-polymesh-logger';
import { MockMiddlewareMetadata } from '~/network/mocks/middleware-metadata.mock';
import { MockNetworkProperties } from '~/network/mocks/network-properties.mock';
import { NetworkService } from '~/network/network.service';
import { POLYMESH_API } from '~/polymesh/polymesh.consts';
import { PolymeshModule } from '~/polymesh/polymesh.module';
import { PolymeshService } from '~/polymesh/polymesh.service';
import { extrinsicWithFees, testValues } from '~/test-utils/consts';
import { MockPolymesh } from '~/test-utils/mocks';
import transactionsConfig from '~/transactions/config/transactions.config';
import { TransactionDto } from '~/transactions/dto/transaction.dto';

jest.mock('@polkadot/util', () => ({
  ...jest.requireActual('@polkadot/util'),
  hexStripPrefix: mockHexStripPrefix,
}));

describe('NetworkService', () => {
  let networkService: NetworkService;
  let polymeshService: PolymeshService;
  let mockPolymeshApi: MockPolymesh;

  const { testAccount } = testValues;

  beforeEach(async () => {
    mockPolymeshApi = new MockPolymesh();

    const module: TestingModule = await Test.createTestingModule({
      imports: [PolymeshModule],
      providers: [
        NetworkService,
        mockPolymeshLoggerProvider,
        { provide: transactionsConfig.KEY, useValue: { submitWatchTimeout: 50000 } },
      ],
    })
      .overrideProvider(POLYMESH_API)
      .useValue(mockPolymeshApi)
      .compile();

    networkService = module.get<NetworkService>(NetworkService);
    polymeshService = module.get<PolymeshService>(PolymeshService);
  });

  afterEach(async () => {
    await polymeshService.close();
  });

  it('should be defined', () => {
    expect(networkService).toBeDefined();
  });

  describe('getNetworkProperties', () => {
    it('should return network properties', async () => {
      const networkProperties = new MockNetworkProperties();

      mockPolymeshApi.network.getNetworkProperties.mockReturnValue(networkProperties);

      const result = await networkService.getNetworkProperties();

      expect(result).toBe(networkProperties);
    });
  });

  describe('getLatestBlock', () => {
    it('should latest block ID', async () => {
      const mockResult = new BigNumber(1);

      mockPolymeshApi.network.getLatestBlock.mockReturnValue(mockResult);

      const result = await networkService.getLatestBlock();

      expect(result).toBe(mockResult);
    });
  });

  describe('getTreasuryAccount', () => {
    it("should return the chain's treasury Account", async () => {
      mockPolymeshApi.network.getTreasuryAccount.mockReturnValue(testAccount);

      const result = networkService.getTreasuryAccount();

      expect(result).toBe(testAccount);
    });
  });

  describe('getTreasuryBalance', () => {
    it('should return the treasury balance', async () => {
      const balance = new BigNumber(100);

      mockPolymeshApi.network.getTreasuryBalance.mockResolvedValue(balance);

      const result = await networkService.getTreasuryBalance();

      expect(result).toBe(balance);
      expect(mockPolymeshApi.network.getTreasuryBalance).toHaveBeenCalled();
    });
  });

  describe('getProtocolFees', () => {
    it('should return protocol fees for the provided tags', async () => {
      const tag = TxTags.asset.CreateAsset;
      const protocolFees = [{ tag, fees: new BigNumber(1) }];

      mockPolymeshApi.network.getProtocolFees.mockResolvedValue(protocolFees);

      const result = await networkService.getProtocolFees([tag]);

      expect(result).toBe(protocolFees);
      expect(mockPolymeshApi.network.getProtocolFees).toHaveBeenCalledWith({
        tags: [tag],
        blockHash: undefined,
      });
    });

    it('should forward block hash when provided', async () => {
      const tag = TxTags.asset.CreateAsset;
      const blockHash = '0x123';
      const protocolFees = [{ tag, fees: new BigNumber(2) }];

      mockPolymeshApi.network.getProtocolFees.mockResolvedValue(protocolFees);

      const result = await networkService.getProtocolFees([tag], blockHash);

      expect(result).toBe(protocolFees);
      expect(mockPolymeshApi.network.getProtocolFees).toHaveBeenCalledWith({
        tags: [tag],
        blockHash,
      });
    });
  });

  describe('getTransactionByHash', () => {
    it('should return the extrinsic details', async () => {
      mockPolymeshApi.network.getTransactionByHash.mockReturnValue(extrinsicWithFees);

      const hash = '0xe105f6726497e41165a04701f4d29fcd0353e88839180dde251e93dd33772ade';

      const result = await networkService.getTransactionByHash(hash);

      expect(result).toEqual(extrinsicWithFees);
      expect(mockPolymeshApi.network.getTransactionByHash).toHaveBeenCalledWith({ txHash: hash });
    });

    it('should look an uppercase hash up in lowercase, as the middleware stores it', async () => {
      mockPolymeshApi.network.getTransactionByHash.mockReturnValue(extrinsicWithFees);

      const hash = '0xE105F6726497E41165A04701F4D29FCD0353E88839180DDE251E93DD33772ADE';

      await networkService.getTransactionByHash(hash);

      expect(mockPolymeshApi.network.getTransactionByHash).toHaveBeenCalledWith({
        txHash: hash.toLowerCase(),
      });
    });
  });

  describe('submitTransaction', () => {
    it('should return the transaction details', async () => {
      mockPolymeshApi.network.submitTransaction.mockReturnValue(extrinsicWithFees);

      const signature = '0x02';

      const mockBody = {
        signature,
        payload: {},
        rawPayload: {},
        method: '0x01',
      } as unknown as TransactionDto;
      const result = await networkService.submitTransaction(mockBody);

      expect(result).toEqual(extrinsicWithFees);
      expect(mockPolymeshApi.network.submitTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ multiSig: null }),
        signature,
        { watchTimeout: 50000 }
      );
    });

    describe('when the SDK throws', () => {
      const mockBody = {
        signature: '0x02',
        payload: {},
        rawPayload: {},
        method: '0x01',
      } as unknown as TransactionDto;

      it('should throw a validation error for a payload that cannot be decoded', async () => {
        mockPolymeshApi.network.submitTransaction.mockRejectedValue(
          new PolymeshError({
            code: ErrorCode.UnexpectedError,
            message: 'Could not create internal Polymesh type: "Extrinsic"',
            data: { type: 'Extrinsic', params: {}, error: new Error('decode failed') },
          })
        );

        await expect(networkService.submitTransaction(mockBody)).rejects.toThrow(
          new AppValidationError('The transaction payload could not be decoded as Extrinsic')
        );
        expect(mockPolymeshLoggerProvider.useValue.warn).toHaveBeenCalled();
      });

      it('should not treat an UnexpectedError without a type as a decode failure', async () => {
        mockPolymeshApi.network.submitTransaction.mockRejectedValue(
          new PolymeshError({ code: ErrorCode.UnexpectedError, message: 'something broke' })
        );

        await expect(networkService.submitTransaction(mockBody)).rejects.toThrow(AppInternalError);
      });

      it('should throw a validation error for a raw polkadot decode error', async () => {
        mockPolymeshApi.network.submitTransaction.mockRejectedValue(
          new Error('createType(Address):: Decoding notanaddress: Invalid decoded address length')
        );

        await expect(networkService.submitTransaction(mockBody)).rejects.toThrow(
          new AppValidationError('The transaction payload could not be decoded as Address')
        );
      });

      it('should map other SDK errors with handleSdkError', async () => {
        mockPolymeshApi.network.submitTransaction.mockRejectedValue(
          new PolymeshError({
            code: ErrorCode.ValidationError,
            message: '`signature` should be a hex encoded string',
          })
        );

        await expect(networkService.submitTransaction(mockBody)).rejects.toThrow(
          AppValidationError
        );
      });

      it('should throw an internal error for unexpected failures', async () => {
        mockPolymeshApi.network.submitTransaction.mockRejectedValue(new Error('boom'));

        await expect(networkService.submitTransaction(mockBody)).rejects.toThrow(AppInternalError);
      });
    });
  });

  describe('getMiddlewareMetadata', () => {
    it('should return middleware metadata', async () => {
      const middlewareMetadata = new MockMiddlewareMetadata();

      mockPolymeshApi.network.getMiddlewareMetadata.mockReturnValue(middlewareMetadata);

      const result = await networkService.getMiddlewareMetadata();

      expect(result).toBe(middlewareMetadata);
    });
  });
});
