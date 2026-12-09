/* eslint-disable import/first */
const mockIsPolymeshError = jest.fn();

import { createMock } from '@golevelup/ts-jest';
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

describe('handleSdkError messages', () => {
  it('should keep the SDK message for a timeout so the client knows the transaction may still land', () => {
    const inputError = new PolymeshError({
      code: ErrorCode.TransactionTimeout,
      message: 'not cancelled and may still be included',
    });
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(true);

    expect(handleSdkError(inputError).message).toContain('not cancelled and may still be included');
  });
});

describe('handleSdkError node rejections', () => {
  const rpcError = (code: number, message: string): Error =>
    Object.assign(new Error(message), { code, name: 'RpcError' });

  it.each([
    [1010, '1010: Invalid Transaction: Transaction has a bad signature'],
    [1010, '1010: Invalid Transaction: Inability to pay some fees , e.g. account balance too low'],
    [1011, '1011: Unknown Transaction Validity: NoUnsignedValidator'],
    [1012, '1012: Transaction temporarily Banned'],
    [1013, '1013: Transaction Already Imported'],
    [1014, '1014: Priority is too low: (1 vs 1)'],
  ])('should map RPC code %s to a 422 that keeps the node message', (code, message) => {
    const inputError = rpcError(code, message);
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(false);

    const error = handleSdkError(inputError);

    expect(error).toBeInstanceOf(AppUnprocessableError);
    expect(error.message).toContain(message);
  });

  it.each([
    ['an RPC error with another code', rpcError(-32603, '-32603: Internal error')],
    ['a code that does not match the message', rpcError(1010, 'something else')],
    [
      'a connectivity error',
      Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
    ],
  ])('should keep %s as an internal error', (_, inputError) => {
    when(mockIsPolymeshError).calledWith(inputError).mockReturnValue(false);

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
