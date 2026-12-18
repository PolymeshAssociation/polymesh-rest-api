/* eslint-disable import/first */
const mockIsPolymeshError = jest.fn();

import { createMock } from '@golevelup/ts-jest';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { PolymeshError } from '@polymeshassociation/polymesh-sdk/base/PolymeshError';
import { ErrorCode, MultiSig } from '@polymeshassociation/polymesh-sdk/types';
import { when } from 'jest-when';

import {
  AppError,
  AppInternalError,
  AppNotFoundError,
  AppUnauthorizedError,
  AppUnprocessableError,
  AppValidationError,
} from '~/common/errors';
import { Class, ProcessMode } from '~/common/types';
import { MockPolymeshTransaction, MockVenue } from '~/test-utils/mocks';
import {
  getPayloadDecodeFailure,
  handleSdkError,
  isFinalNodeRejection,
  MultiSigProposalResult,
  prepareProcedure,
  processTransaction,
} from '~/transactions/transactions.util';

jest.mock('@polymeshassociation/polymesh-sdk/utils', () => ({
  ...jest.requireActual('@polymeshassociation/polymesh-sdk/utils'),
  isPolymeshError: mockIsPolymeshError,
}));

describe('processTransaction', () => {
  describe('it should handle Polymesh errors', () => {
    type Case = [ErrorCode, Class<AppError>];
    const cases: Case[] = [
      [ErrorCode.NotAuthorized, AppUnauthorizedError],
      [ErrorCode.ValidationError, AppValidationError],
      [ErrorCode.UnmetPrerequisite, AppUnprocessableError],
      [ErrorCode.InsufficientBalance, AppUnprocessableError],
      [ErrorCode.DataUnavailable, AppNotFoundError],
      [ErrorCode.FatalError, AppInternalError],
      [ErrorCode.NotSupported, AppUnprocessableError],
    ];
    test.each(cases)('should transform %p into %p', async (code, expected) => {
      const mockVenue = new MockVenue();

      const mockError = { code, message: 'Error message' };
      mockVenue.modify.mockImplementation(() => {
        throw mockError;
      });

      mockIsPolymeshError.mockReturnValue(true);

      await expect(
        processTransaction(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          mockVenue.modify as any,
          {},
          {},
          { processMode: ProcessMode.Submit, signer: 'Alice' }
        )
      ).rejects.toBeInstanceOf(expected);

      mockIsPolymeshError.mockReset();
    });

    it('should catch address not present in signing manager errors', async () => {
      const mockVenue = new MockVenue();

      const mockError = {
        code: ErrorCode.General,
        message: 'The Account is not part of the Signing Manager attached to the SDK',
      };
      mockVenue.modify.mockImplementation(() => {
        throw mockError;
      });

      mockIsPolymeshError.mockReturnValue(true);

      await expect(
        processTransaction(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          mockVenue.modify as any,
          {},
          {},
          { processMode: ProcessMode.Submit, signer: 'Alice' }
        )
      ).rejects.toBeInstanceOf(AppValidationError);

      mockIsPolymeshError.mockReset();
    });
  });

  describe('it should handle non polymesh errors', () => {
    it('should transform errors into AppInternalError', async () => {
      const mockVenue = new MockVenue();
      const result = processTransaction(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mockVenue.modify as any,
        {},
        {},
        { processMode: ProcessMode.Submit, signer: 'Alice' }
      );

      mockVenue.modify.mockImplementationOnce(() => {
        throw new Error('Foo');
      });

      await expect(result).rejects.toBeInstanceOf(AppInternalError);

      mockVenue.modify.mockImplementationOnce(() => {
        // eslint-disable-next-line no-throw-literal
        throw 'Some unexpected error';
      });

      await expect(result).rejects.toBeInstanceOf(AppInternalError);
    });
  });

  describe('with dryRun', () => {
    it('should handle dry run process mode', async () => {
      const mockVenue = new MockVenue();

      const mockTransaction = new MockPolymeshTransaction();
      const run = mockTransaction.run;

      mockVenue.modify.mockResolvedValue(mockTransaction);

      await processTransaction(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mockVenue.modify as any,
        {},
        {},
        { processMode: ProcessMode.DryRun, signer: 'Alice' }
      );

      expect(run).not.toHaveBeenCalled();
    });

    it('should handle dry run process mode with MultiSig signers', async () => {
      const mockVenue = new MockVenue();

      const mockTransaction = new MockPolymeshTransaction();
      mockTransaction.multiSig = createMock<MultiSig>({ address: 'someAddress' });

      const runAsProposal = mockTransaction.runAsProposal;

      mockVenue.modify.mockResolvedValue(mockTransaction);

      const processedTx = await processTransaction(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mockVenue.modify as any,
        {},
        {},
        { processMode: ProcessMode.DryRun, signer: 'Alice' }
      );

      expect(runAsProposal).not.toHaveBeenCalled();

      expect((processedTx as MultiSigProposalResult).result.toHuman()).toEqual({
        multiSigAddress: 'someAddress',
        id: '-1',
      });
    });
  });

  describe('with offline', () => {
    it('should handle offline process mode', async () => {
      const mockVenue = new MockVenue();

      const mockTransaction = new MockPolymeshTransaction();
      const run = mockTransaction.run;

      mockVenue.modify.mockResolvedValue(mockTransaction);

      await processTransaction(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mockVenue.modify as any,
        {},
        {},
        { processMode: ProcessMode.Offline, signer: 'Alice' }
      );

      expect(run).not.toHaveBeenCalled();
    });
  });
});

describe('prepareProcedure', () => {
  const signingAccount = 'someAddress';
  it('should call the method with args when they are required', () => {
    const mockMethod = jest.fn();
    // define length so mock method appears to require args
    Object.defineProperty(mockMethod, 'length', { value: 1, writable: false });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    prepareProcedure(mockMethod as any, { arg1: 'someValue' }, { signingAccount });

    expect(mockMethod).toHaveBeenCalledWith({ arg1: 'someValue' }, { signingAccount });
  });

  it('should call the method with only opts when args are not required', () => {
    const mockMethod = jest.fn();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    prepareProcedure(mockMethod as any, {}, { signingAccount });

    expect(mockMethod).toHaveBeenCalledWith({ signingAccount });
  });
});

const testCases = [
  {
    inputError: new PolymeshError({ code: ErrorCode.NoDataChange, message: '' }),
    expectedError: AppValidationError,
    description: 'NoDataChange error',
    isPolymeshError: true,
  },
  {
    inputError: new PolymeshError({ code: ErrorCode.InsufficientBalance, message: '' }),
    expectedError: AppUnprocessableError,
    description: 'InsufficientBalance error',
    isPolymeshError: true,
  },
  {
    inputError: new PolymeshError({ code: ErrorCode.DataUnavailable, message: '' }),
    expectedError: AppNotFoundError,
    description: 'DataUnavailable error',
    isPolymeshError: true,
  },
  {
    inputError: new PolymeshError({ code: ErrorCode.TransactionReverted, message: '' }),
    expectedError: AppUnprocessableError,
    description: 'TransactionReverted error',
    isPolymeshError: true,
  },
  {
    inputError: new PolymeshError({ code: ErrorCode.TransactionAborted, message: '' }),
    expectedError: AppUnprocessableError,
    description: 'TransactionAborted error',
    isPolymeshError: true,
  },
  {
    inputError: new PolymeshError({ code: ErrorCode.TransactionTimeout, message: '' }),
    expectedError: AppUnprocessableError,
    description: 'TransactionTimeout error',
    isPolymeshError: true,
  },
  {
    inputError: new PolymeshError({ code: ErrorCode.FatalError, message: '' }),
    expectedError: AppInternalError,
    description: 'Unknown PolymeshError code',
    isPolymeshError: true,
  },
  {
    inputError: new PolymeshError({ code: ErrorCode.NotSupported, message: '' }),
    expectedError: AppUnprocessableError,
    description: 'NotSupported error',
    isPolymeshError: true,
  },
  {
    inputError: new Error(''),
    expectedError: AppInternalError,
    description: 'Generic Error',
    isPolymeshError: false,
  },
  {
    inputError: 'Unknown error',
    expectedError: AppInternalError,
    description: 'Unknown error type',
    isPolymeshError: false,
  },
] as const;

describe('handleSdkError', () => {
  testCases.forEach(({ inputError, expectedError, description, isPolymeshError }) => {
    test(`should handle ${description}`, () => {
      when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(isPolymeshError);

      const error = handleSdkError(inputError);

      expect(error).toBeInstanceOf(expectedError);
    });
  });
});

describe('handleSdkError timeouts', () => {
  const watchMessage =
    'The transaction was broadcast but was not found in a finalized block within the allotted time. It has not been cancelled and may still be included — it can be tracked by hash with `network.watchTransaction`';

  it('should give the hash and the REST route to check it with, in place of the SDK method', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.TransactionTimeout,
      message: watchMessage,
      data: {
        transactionHash: '0x01',
        startingBlock: new BigNumber(100),
        blockHash: '0x02',
        watchTimeout: 5000,
      },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    const error = handleSdkError(inputError) as AppUnprocessableError;

    expect(error).toBeInstanceOf(AppUnprocessableError);
    expect(error.message).toContain('may still be included');
    expect(error.message).toContain('GET /transactions/0x01/details');
    expect(error.message).not.toContain('watchTransaction');
    expect(error.data).toEqual({
      transactionHash: '0x01',
      startingBlock: '100',
      blockHash: '0x02',
    });
  });

  it('should leave out what the SDK did not give', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.TransactionTimeout,
      message: 'The transaction was not broadcast within the allotted time',
      data: { transactionHash: '0x01', broadcastTimeout: 1000 },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    const error = handleSdkError(inputError) as AppUnprocessableError;

    expect(error.message).toContain('not broadcast within the allotted time');
    expect(error.data).toEqual({ transactionHash: '0x01' });
  });

  it('should keep the SDK message for a timeout without a hash', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.TransactionTimeout,
      message: 'not cancelled and may still be included',
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    const error = handleSdkError(inputError) as AppUnprocessableError;

    expect(error.message).toContain('not cancelled and may still be included');
    expect(error.data).toBeUndefined();
  });
});

describe('handleSdkError node rejections', () => {
  const rejections = [
    '1010: Invalid Transaction: Transaction has a bad signature',
    '1010: Invalid Transaction: Inability to pay some fees , e.g. account balance too low',
    '1011: Unknown Transaction Validity: NoUnsignedValidator',
    '1012: Transaction is temporarily banned',
    '1013: Transaction Already Imported',
    '1014: Priority is too low: (1 vs 1)',
  ];

  describe.each([
    [
      'a PolymeshError the SDK wrapped it in',
      (message: string): Error =>
        new PolymeshError({
          code: ErrorCode.UnexpectedError,
          message,
          // the SDK keeps the RPC code of the node's error, and none for a connectivity error
          data: { rpcCode: Number(message.split(':')[0]) || undefined },
        }),
      true,
    ],
    ['a raw RpcError', (message: string) => new Error(message), false],
  ])('as %s', (_, build, isPolymeshError) => {
    it.each(rejections)('should map "%s" to a 422 that keeps the node message', message => {
      const inputError = build(message);
      when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(isPolymeshError);

      const error = handleSdkError(inputError);

      expect(error).toBeInstanceOf(AppUnprocessableError);
      expect(error.message).toContain(message);
    });

    it.each([
      '-32603: Internal error',
      '2000: Something else',
      'connect ECONNREFUSED 127.0.0.1:9944',
      'The WebSocket connection was closed',
    ])('should keep "%s" as an internal error', message => {
      const inputError = build(message);
      when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(isPolymeshError);

      expect(handleSdkError(inputError)).toBeInstanceOf(AppInternalError);
    });
  });

  it.each([
    [1010, false],
    [1011, false],
    [1012, true],
    [1013, true],
    [1014, false],
  ])('should say whether a %s may already be in flight: %s', (rpcCode, mayBeInFlight) => {
    const inputError = new PolymeshError({
      code: ErrorCode.UnexpectedError,
      message: `${rpcCode}: refused`,
      data: { rpcCode },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(handleSdkError(inputError).message.includes('may already be in flight')).toBe(
      mayBeInFlight
    );
    expect(isFinalNodeRejection(inputError)).toBe(!mayBeInFlight);
  });

  it('should not take any other error for a final node rejection', () => {
    expect(isFinalNodeRejection(new Error('connect ECONNREFUSED'))).toBe(false);
    expect(isFinalNodeRejection('nope')).toBe(false);
  });

  it('should go by the RPC code, not the message, of a wrapped error', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.UnexpectedError,
      message: '1010: Invalid Transaction',
      data: { rpcCode: -32603 },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(handleSdkError(inputError)).toBeInstanceOf(AppInternalError);
  });

  it('should go by the code of a raw RpcError when it has one', () => {
    const refusal = Object.assign(new Error('Invalid Transaction'), { code: 1010 });
    const other = Object.assign(new Error('1010: not this one'), { code: 'ECONNRESET' });
    when(mockIsPolymeshError).calledWith(refusal).mockReturnValue(false);
    when(mockIsPolymeshError).calledWith(other).mockReturnValue(false);

    expect(handleSdkError(refusal)).toBeInstanceOf(AppUnprocessableError);
    expect(handleSdkError(other)).toBeInstanceOf(AppInternalError);
  });

  it('should not treat a different PolymeshError code as a node rejection', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.General,
      message: '1010: not from the node',
      data: { rpcCode: 1010 },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(handleSdkError(inputError)).toBeInstanceOf(AppInternalError);
  });
});

describe('getPayloadDecodeFailure', () => {
  it('should return the type and the underlying cause from an UnexpectedError that carries them', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.UnexpectedError,
      message: 'Could not create internal Polymesh type',
      data: { type: 'Extrinsic', error: new Error('Invalid decoded address length') },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(getPayloadDecodeFailure(inputError)).toEqual({
      type: 'Extrinsic',
      detail: 'Invalid decoded address length',
    });
  });

  it('should fall back to the error message when the UnexpectedError has no underlying cause', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.UnexpectedError,
      message: 'wrapped',
      data: { type: 'Call' },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(getPayloadDecodeFailure(inputError)).toEqual({ type: 'Call', detail: 'wrapped' });
  });

  it('should return undefined for an UnexpectedError without a type', () => {
    const inputError = new PolymeshError({ code: ErrorCode.UnexpectedError, message: '' });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(getPayloadDecodeFailure(inputError)).toBeUndefined();
  });

  it('should return undefined for other PolymeshError codes', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.ValidationError,
      message: '',
      data: { type: 'Extrinsic' },
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(getPayloadDecodeFailure(inputError)).toBeUndefined();
  });

  it('should return undefined for a type that is not decoded from the client payload', () => {
    const wrapped = new PolymeshError({
      code: ErrorCode.UnexpectedError,
      message: '',
      data: { type: 'Hash' },
    });
    const raw = new Error('createType(EventRecord):: could not decode');
    when(mockIsPolymeshError).calledWith(wrapped).mockReturnValue(true);
    when(mockIsPolymeshError).calledWith(raw).mockReturnValue(false);

    expect(getPayloadDecodeFailure(wrapped)).toBeUndefined();
    expect(getPayloadDecodeFailure(raw)).toBeUndefined();
  });

  it('should return the type and message of a raw polkadot createType error', () => {
    const message = 'createType(Address):: Decoding x: Invalid decoded address length';
    const inputError = new Error(message);
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(false);

    expect(getPayloadDecodeFailure(inputError)).toEqual({ type: 'Address', detail: message });
  });

  it('should return undefined for any other error', () => {
    const inputError = new Error('1010: Invalid Transaction');
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(false);

    expect(getPayloadDecodeFailure(inputError)).toBeUndefined();
    expect(getPayloadDecodeFailure('nope')).toBeUndefined();
  });
});
