/* istanbul ignore file */

import { Matches } from 'class-validator';

import { TRANSACTION_HASH_PATTERN } from '~/transactions/transactions.consts';

export class TransactionHashParamsDto {
  @Matches(TRANSACTION_HASH_PATTERN, {
    message: 'hash must be 0x followed by 64 hexadecimal digits',
  })
  readonly hash: string;
}
