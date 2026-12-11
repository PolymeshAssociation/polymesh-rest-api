/* istanbul ignore file */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { EventIdEnum, HistoricHolderTransaction } from '@polymeshassociation/polymesh-sdk/types';
import { Type } from 'class-transformer';

import { FromBigNumber } from '~/common/decorators/transformation';
import { EventIdentifierModel } from '~/common/models/event-identifier.model';
import { PortfolioIdentifierModel } from '~/portfolios/models/portfolio-identifier.model';
import { createPortfolioIdentifierModel } from '~/portfolios/portfolios.util';

export class HistoricHolderTransactionModel extends EventIdentifierModel {
  @ApiProperty({
    description: 'The event that identifies the type of transaction',
    enum: EventIdEnum,
    example: EventIdEnum.AssetBalanceUpdated,
  })
  readonly event: EventIdEnum;

  @ApiProperty({
    description: 'ID of the Asset or NFT collection',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  readonly asset: string;

  @ApiProperty({
    description: 'Ticker linked to the Asset now. Null when the Asset has none',
    type: 'string',
    nullable: true,
    example: 'TICKER',
  })
  readonly assetTicker: string | null;

  @ApiProperty({
    description:
      'Name of the Asset now: a later rename shows here, not the name at the time of the transaction. Null when the Asset has no name',
    type: 'string',
    nullable: true,
    example: 'Some Asset',
  })
  readonly assetName: string | null;

  @ApiPropertyOptional({
    description: 'Amount transferred. Present for a fungible Asset only',
    type: 'string',
    example: '100',
  })
  @FromBigNumber()
  readonly amount?: BigNumber;

  @ApiPropertyOptional({
    description: 'IDs of the NFTs transferred. Present for an NFT collection only',
    type: 'string',
    isArray: true,
    example: ['1', '2'],
  })
  @FromBigNumber()
  readonly nfts?: BigNumber[];

  @ApiProperty({
    description: 'Origin Portfolio. Null for an issuance',
    type: PortfolioIdentifierModel,
    nullable: true,
  })
  @Type(() => PortfolioIdentifierModel)
  readonly from: PortfolioIdentifierModel | null;

  @ApiProperty({
    description:
      'Name of the origin Portfolio now. Null for a Default Portfolio, which has no name, and when `from` is null',
    type: 'string',
    nullable: true,
    example: 'Trading',
  })
  readonly fromPortfolioName: string | null;

  @ApiProperty({
    description: 'Origin Account. Null for an issuance, or when the origin holder is a Portfolio',
    type: 'string',
    nullable: true,
    example: '5grwXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXx',
  })
  readonly fromAccount: string | null;

  @ApiProperty({
    description:
      'DID of the sender when the transaction happened. Null for an issuance, or when the sender is an Account with no known Identity. Check `event` rather than reading a null as an issuance',
    type: 'string',
    nullable: true,
    example: '0x0600000000000000000000000000000000000000000000000000000000000000',
  })
  readonly fromIdentity: string | null;

  @ApiProperty({
    description: 'Destination Portfolio. Null for a redemption',
    type: PortfolioIdentifierModel,
    nullable: true,
  })
  @Type(() => PortfolioIdentifierModel)
  readonly to: PortfolioIdentifierModel | null;

  @ApiProperty({
    description:
      'Name of the destination Portfolio now. Null for a Default Portfolio, which has no name, and when `to` is null',
    type: 'string',
    nullable: true,
    example: null,
  })
  readonly toPortfolioName: string | null;

  @ApiProperty({
    description:
      'Destination Account. Null for a redemption, or when the destination holder is a Portfolio',
    type: 'string',
    nullable: true,
    example: null,
  })
  readonly toAccount: string | null;

  @ApiProperty({
    description:
      'DID of the receiver when the transaction happened. Null for a redemption, or when the receiver is an Account with no known Identity. Check `event` rather than reading a null as a redemption',
    type: 'string',
    nullable: true,
    example: '0x0611111111111111111111111111111111111111111111111111111111111111',
  })
  readonly toIdentity: string | null;

  @ApiProperty({
    description:
      'Whether both sides belong to one Identity, as in a Portfolio movement. Null for an issuance or a redemption, which have one side only',
    type: 'boolean',
    nullable: true,
    example: false,
  })
  readonly isInternalTransfer: boolean | null;

  @ApiPropertyOptional({
    description:
      'Memo of a Portfolio movement or of a funds transfer. The memo of an executed Instruction is `instructionMemo`',
    type: 'string',
  })
  readonly memo?: string;

  @ApiProperty({
    description:
      'Index of the extrinsic that made the transaction in its block. Null when no extrinsic made it, such as a settlement the chain executed at the start of a block',
    type: 'string',
    nullable: true,
    example: '1',
  })
  readonly extrinsicIndex: string | null;

  @ApiPropertyOptional({
    description: 'Name of the funding round. Present for an issuance only',
    type: 'string',
  })
  readonly fundingRound?: string;

  @ApiPropertyOptional({
    description: 'ID of the executed Instruction. Present for a settlement only',
    type: 'string',
    example: '123',
  })
  readonly instructionId?: string;

  @ApiPropertyOptional({
    description: 'Memo of the executed Instruction. Present for a settlement only',
    type: 'string',
  })
  readonly instructionMemo?: string;

  constructor(transaction: HistoricHolderTransaction) {
    const {
      blockNumber,
      blockHash,
      blockDate,
      eventIndex,
      event,
      asset,
      assetTicker,
      assetName,
      from,
      fromPortfolioName,
      fromAccount,
      fromIdentity,
      to,
      toPortfolioName,
      toAccount,
      toIdentity,
      isInternalTransfer,
      memo,
      extrinsicIndex,
      fundingRound,
      instructionId,
      instructionMemo,
    } = transaction;

    super({ blockNumber, blockHash, blockDate, eventIndex });

    Object.assign(this, {
      event,
      asset: asset.id,
      assetTicker,
      assetName,
      ...('nfts' in transaction
        ? { nfts: transaction.nfts.map(({ id }) => id) }
        : { amount: transaction.amount }),
      from: from ? createPortfolioIdentifierModel(from) : null,
      fromPortfolioName,
      fromAccount: fromAccount?.address ?? null,
      fromIdentity: fromIdentity?.did ?? null,
      to: to ? createPortfolioIdentifierModel(to) : null,
      toPortfolioName,
      toAccount: toAccount?.address ?? null,
      toIdentity: toIdentity?.did ?? null,
      isInternalTransfer,
      memo,
      extrinsicIndex: extrinsicIndex?.toString() ?? null,
      fundingRound,
      instructionId: instructionId?.toString(),
      instructionMemo,
    });
  }
}
