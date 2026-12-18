/* istanbul ignore file */

import { ApiHideProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmpty, IsOptional, IsString } from 'class-validator';

import { ToBoolean } from '~/common/decorators/transformation';
import { IsAsset } from '~/common/decorators/validation';
import { MiddlewarePaginatedParamsDto } from '~/common/dto/middleware-paginated-params.dto';

export class GetTransactionsDto extends MiddlewarePaginatedParamsDto {
  /**
   * replaced by `signer`. Refused, rather than dropped by the whitelist, so a client still sending it does not get
   *   unfiltered results
   */
  @ApiHideProperty()
  @IsEmpty({
    message:
      '`account` is no longer supported: use `signer` to get the transfers an Account signed',
  })
  readonly account?: unknown;

  @ApiPropertyOptional({
    description:
      'Only the transfers whose event was emitted by an extrinsic this Account signed. A transfer no extrinsic made, such as one the scheduler executed, never matches. It does not select the Account as a holder',
    example: '5grwXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXxxXx',
  })
  @IsOptional()
  @IsString()
  readonly signer?: string;

  @ApiPropertyOptional({
    description: 'Only the transactions of this Asset (Ticker/Asset ID)',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @IsOptional()
  @IsAsset()
  readonly asset?: string;

  @ApiPropertyOptional({
    description:
      'Only the transactions of NFT collections when `true`, and only those of fungible Assets when `false`',
    type: 'boolean',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  readonly nonFungible?: boolean;

  @ApiPropertyOptional({
    description:
      'Only the transfers between two sides of one Identity, such as Portfolio movements, when `true`. When `false`, only the others, issuances and redemptions included',
    type: 'boolean',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  readonly isInternalTransfer?: boolean;

  @ApiPropertyOptional({
    description:
      'Only the transactions an executed Instruction made when `true`, and only the others, such as issuances, redemptions, Portfolio movements and direct transfers, when `false`',
    type: 'boolean',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  readonly hasInstruction?: boolean;
}
