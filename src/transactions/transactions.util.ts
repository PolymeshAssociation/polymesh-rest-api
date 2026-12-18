import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { PolymeshError } from '@polymeshassociation/polymesh-sdk/base/PolymeshError';
import {
  ErrorCode,
  Fees,
  GenericPolymeshTransaction,
  MultiSigProposal,
  NoArgsProcedureMethod,
  PayingAccountType,
  ProcedureMethod,
  ProcedureOpts,
  TransactionPayload,
  TransactionStatus,
} from '@polymeshassociation/polymesh-sdk/types';
import {
  isPolymeshError,
  isPolymeshTransaction,
  isPolymeshTransactionBatch,
} from '@polymeshassociation/polymesh-sdk/utils';
import { pickBy } from 'lodash';

import { TransactionOptionsDto } from '~/common/dto/transaction-options.dto';
import {
  AppError,
  AppInternalError,
  AppNotFoundError,
  AppUnauthorizedError,
  AppUnprocessableError,
  AppValidationError,
  isAppError,
} from '~/common/errors';
import { BatchTransactionModel } from '~/common/models/batch-transaction.model';
import { TransactionModel } from '~/common/models/transaction.model';
import { ProcessMode } from '~/common/types';
import { ResultType } from '~/transactions/types';

export type TransactionDetails = {
  status: TransactionStatus;
  fees: Fees;
  supportsSubsidy: boolean;
  payingAccount: {
    type: PayingAccountType;
    address: string;
    balance: BigNumber;
  };
};

export interface MultiSigProposalResult {
  result: MultiSigProposal;
  resultType: ResultType.MultiSigProposal;
  transactions: (TransactionModel | BatchTransactionModel)[];
  details: TransactionDetails;
  isDryRun?: boolean;
}

export type DirectTransactionResult<T> = {
  result: T;
  resultType: ResultType.Direct;
  transactions: (TransactionModel | BatchTransactionModel)[];
  details: TransactionDetails;
  isDryRun?: boolean;
};

export type TransactionResult<T> = DirectTransactionResult<T> | MultiSigProposalResult;

export type TransactionPayloadResult = {
  details: TransactionDetails;
  transactionPayload: TransactionPayload;
};

type WithArgsProcedureMethod<T> = T extends NoArgsProcedureMethod<unknown, unknown> ? never : T;

export type Method<M, R, T> = WithArgsProcedureMethod<ProcedureMethod<M, R, T>>;

/**
 * a helper function to handle when procedures have args and those without args
 */
export async function prepareProcedure<MethodArgs, ReturnType, TransformedReturnType = ReturnType>(
  method: Method<MethodArgs, ReturnType, TransformedReturnType>,
  args: MethodArgs,
  opts: ProcedureOpts
): Promise<GenericPolymeshTransaction<ReturnType, TransformedReturnType>> {
  try {
    if (method.length === 0) {
      return await method(opts as MethodArgs);
    } else {
      return await method(args, opts);
    }
  } catch (error) {
    throw handleSdkError(error);
  }
}

export async function processTransaction<
  MethodArgs,
  ReturnType,
  TransformedReturnType = ReturnType
>(
  method: Method<MethodArgs, ReturnType, TransformedReturnType>,
  args: MethodArgs,
  opts: ProcedureOpts,
  transactionOptions: TransactionOptionsDto
): Promise<TransactionResult<TransformedReturnType> | TransactionPayloadResult> {
  const { processMode, metadata } = transactionOptions;

  try {
    const procedure = await prepareProcedure(method, args, opts);

    const supportsSubsidy = procedure.supportsSubsidy();

    const totalFees = await procedure.getTotalFees();

    const {
      fees,
      payingAccountData: { balance, type, account },
    } = totalFees;

    const details: TransactionDetails = {
      status: procedure.status,
      fees,
      supportsSubsidy,
      payingAccount: {
        balance,
        type,
        address: account.address,
      },
    };

    if (processMode === ProcessMode.DryRun) {
      if (procedure.multiSig) {
        const multiSigAddress = procedure.multiSig.address;

        return {
          details,
          // provide a fake proposal entity
          result: { toHuman: () => ({ multiSigAddress, id: '-1' }) } as unknown as MultiSigProposal,
          resultType: ResultType.MultiSigProposal,
          transactions: [],
          isDryRun: true,
        };
      } else {
        return {
          details,
          result: {} as TransformedReturnType,
          resultType: ResultType.Direct,
          transactions: [],
          isDryRun: true,
        };
      }
    }

    if (processMode === ProcessMode.Offline) {
      const transactionPayload = await procedure.toSignablePayload(metadata);
      return { details, transactionPayload };
    }

    const result = procedure.multiSig ? await procedure.runAsProposal() : await procedure.run();

    const assembleTransactionResponse = <T, R = T>(
      transaction: GenericPolymeshTransaction<T, R>
    ): TransactionModel | BatchTransactionModel => {
      let tagDetails;
      if (isPolymeshTransaction(transaction)) {
        const { tag } = transaction;
        tagDetails = { transactionTag: tag };
      } else if (isPolymeshTransactionBatch(transaction)) {
        const { transactions } = transaction;
        tagDetails = {
          transactionTags: transactions.map(({ tag }) => tag),
        };
      } else {
        throw new AppInternalError(
          'Unsupported transaction details received. Please report this issue to the Polymesh team'
        );
      }
      const { blockHash, txHash, blockNumber } = transaction;
      const constructorParams = {
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        blockHash: blockHash!,
        transactionHash: txHash!,
        blockNumber: blockNumber!,
        ...tagDetails,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
      };

      if ('transactionTag' in constructorParams) {
        return new TransactionModel(constructorParams);
      }
      return new BatchTransactionModel(constructorParams);
    };

    if (procedure.multiSig) {
      return {
        result: result as MultiSigProposal,
        resultType: ResultType.MultiSigProposal,
        transactions: [assembleTransactionResponse(procedure)],
        details,
      };
    }

    return {
      result: result as TransformedReturnType,
      resultType: ResultType.Direct,
      transactions: [assembleTransactionResponse(procedure)],
      details,
    };
  } catch (err) {
    throw handleSdkError(err);
  }
}

export function handleSdkError(err: unknown): AppError {
  if (isAppError(err)) {
    // don't transform App level errors
    return err;
  }

  if (isPolymeshError(err)) {
    const { message, code } = err;

    // catch address not present error from the signing manager
    if (
      code === ErrorCode.General &&
      message.includes('not part of the Signing Manager attached to the SDK')
    ) {
      throw new AppValidationError(message);
    }

    if (isNodeRejection(err)) {
      // the SDK wraps the node's refusal of a submitted transaction, keeping its message
      return toNodeRejectionError(err);
    }

    switch (code) {
      case ErrorCode.NoDataChange:
      case ErrorCode.ValidationError:
      case ErrorCode.EntityInUse:
        return new AppValidationError(message);
      case ErrorCode.InsufficientBalance:
      case ErrorCode.UnmetPrerequisite:
      case ErrorCode.LimitExceeded:
      case ErrorCode.TransactionReverted:
      case ErrorCode.TransactionAborted:
        return new AppUnprocessableError(message);
      case ErrorCode.TransactionTimeout:
        // a timeout doesn't cancel the transaction, so the client needs to know how to check it before submitting again
        return toTimeoutError(err);
      case ErrorCode.DataUnavailable:
        return new AppNotFoundError(message, '');
      case ErrorCode.NotAuthorized:
        return new AppUnauthorizedError(message);
      case ErrorCode.NotSupported:
        return new AppUnprocessableError(
          message || 'This operation is not supported on this chain version'
        );
      default:
        return new AppInternalError(message);
    }
  }

  if (err instanceof Error && isNodeRejection(err)) {
    // the node refused the extrinsic because of what the client sent, and the message says why
    return toNodeRejectionError(err);
  }

  if (err instanceof Error) {
    return new AppInternalError(err.message);
  }

  return new AppInternalError('An unexpected error occurred');
}

/**
 * Substrate RPC codes for an extrinsic the node refuses to accept into its pool because of the submitted transaction
 *
 * - 1010: invalid transaction (bad signature, stale or future nonce, cannot pay fees, ...)
 * - 1011: unknown transaction validity (e.g. the extrinsic is not acceptable as sent, such as an unsigned one)
 * - 1012: temporarily banned (recently found invalid)
 * - 1013: already imported
 * - 1014: priority too low (replaces a pending transaction with the same nonce)
 */
const NODE_REJECTION_CODES = new Set([1010, 1011, 1012, 1013, 1014]);

/**
 * The {@link NODE_REJECTION_CODES} that do not settle the outcome, as the same transaction may already be in flight
 */
const IN_FLIGHT_REJECTION_CODES = new Set([1012, 1013]);

/**
 * The code the node refused a submitted transaction with because of the client's input, if that is what the error reports
 *
 * @note the SDK wraps the node's error in a `PolymeshError` (`UnexpectedError`) with the RPC code in `data.rpcCode`. A
 *   raw polkadot-js `RpcError` has it in `code`, and its message starts with `<code>: `, which is read when `code` is
 *   missing. Connectivity and other node failures use different codes and are not matched
 */
function getNodeRejectionCode(err: unknown): number | undefined {
  let code: unknown;

  if (isPolymeshError(err)) {
    code = err.code === ErrorCode.UnexpectedError ? err.data?.rpcCode : undefined;
  } else if (err instanceof Error) {
    code = (err as { code?: unknown }).code ?? Number(/^(\d+): /.exec(err.message)?.[1]);
  }

  return typeof code === 'number' && NODE_REJECTION_CODES.has(code) ? code : undefined;
}

/**
 * Whether the error reports that the node refused a submitted transaction because of the client's input
 */
function isNodeRejection(err: unknown): boolean {
  return getNodeRejectionCode(err) !== undefined;
}

/**
 * Whether the node refused a submitted transaction in a way that means it will not be included in a block
 *
 * @note false for a refusal that says the same transaction may already be in flight
 */
export function isFinalNodeRejection(err: unknown): boolean {
  const code = getNodeRejectionCode(err);

  return code !== undefined && !IN_FLIGHT_REJECTION_CODES.has(code);
}

/**
 * Convert a node refusal into a 422 that keeps the node's message, which says why
 *
 * @note the SDK does not give the hash for a refusal, so the client can only be told to check
 */
function toNodeRejectionError(err: Error): AppUnprocessableError {
  if (isFinalNodeRejection(err)) {
    return new AppUnprocessableError(err.message);
  }

  return new AppUnprocessableError(
    `${err.message}. The same transaction may already be in flight, so check whether it was included before submitting it again`
  );
}

/**
 * The end of the SDK's timeout message, which names an SDK method the REST API does not offer
 */
const SDK_TRACKING_HINT = ' — it can be tracked by hash with `network.watchTransaction`';

/**
 * Convert a timeout into a 422 that tells the client how to find out whether the transaction was included
 *
 * @note the SDK gives the hash, and the block tracking started from, in `data` when a submitted transaction times out.
 *   Without a hash, the timeout keeps the SDK message
 */
function toTimeoutError({ message, data }: PolymeshError): AppUnprocessableError {
  const transactionHash = data?.transactionHash;

  if (typeof transactionHash !== 'string') {
    return new AppUnprocessableError(message);
  }

  const { startingBlock, blockHash } = data ?? {};

  return new AppUnprocessableError(
    `${message.replace(
      SDK_TRACKING_HINT,
      ''
    )}. Look it up with GET /transactions/${transactionHash}/details before submitting it again. A 404 there means it has not been found yet, which can also be because the middleware has not indexed it`,
    pickBy(
      {
        transactionHash,
        startingBlock: startingBlock instanceof BigNumber ? startingBlock.toString() : undefined,
        blockHash: typeof blockHash === 'string' ? blockHash : undefined,
      },
      value => value !== undefined
    )
  );
}

/**
 * The types a client supplied payload is decoded into before the transaction is broadcast
 *
 * @note errors for any other type are not attributed to the client, e.g. decoding block data while waiting for finalization
 */
const PAYLOAD_DECODE_TYPES = new Set(['Extrinsic', 'Call', 'Address', 'ExtrinsicSignature']);

export type PayloadDecodeFailure = {
  type: string;
  /**
   * The underlying polkadot-js message. Never includes the payload itself
   */
  detail: string;
};

/**
 * Returns what failed to SCALE-decode if the error was raised while decoding a client supplied payload
 *
 * @note depending on the code path the SDK either wraps these in an `UnexpectedError` that carries the `type` and the
 *   original `error`, or lets the raw polkadot-js `createType(<type>)::...` error through
 */
export function getPayloadDecodeFailure(err: unknown): PayloadDecodeFailure | undefined {
  let type: string | undefined;
  let detail: string | undefined;

  if (isPolymeshError(err)) {
    const data = err.data as { type?: unknown; error?: unknown } | undefined;

    if (err.code === ErrorCode.UnexpectedError && typeof data?.type === 'string') {
      type = data.type;
      detail = data.error instanceof Error ? data.error.message : err.message;
    }
  } else if (err instanceof Error) {
    type = /^createType\(([^)]+)\)/.exec(err.message)?.[1];
    detail = err.message;
  }

  if (!type || !detail || !PAYLOAD_DECODE_TYPES.has(type)) {
    return undefined;
  }

  return { type, detail };
}
