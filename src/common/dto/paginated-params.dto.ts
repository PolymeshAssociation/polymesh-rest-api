/* istanbul ignore file */

import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { IsOptional } from 'class-validator';

import { ToBigNumber } from '~/common/decorators/transformation';
import { IsBigNumber } from '~/common/decorators/validation';

export class PaginatedParamsDto {
  @IsBigNumber({
    min: 1,
    max: 30,
    integer: true,
  })
  @ToBigNumber()
  readonly size: BigNumber = new BigNumber(10);

  /**
   * a numeric offset for the middleware, or a key for an endpoint that pages through the chain, so it is not validated here
   */
  @IsOptional()
  readonly start?: string | BigNumber;
}
