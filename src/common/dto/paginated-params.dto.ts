/* istanbul ignore file */

import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { IsOptional } from 'class-validator';

import { ToBigNumber } from '~/common/decorators/transformation';
import { IsBigNumber } from '~/common/decorators/validation';

export class PaginatedParamsDto {
  @IsBigNumber({
    max: 30,
  })
  @ToBigNumber()
  readonly size: BigNumber = new BigNumber(10);

  @IsOptional()
  readonly start?: string | BigNumber;
}
