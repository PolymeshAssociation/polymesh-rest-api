/* istanbul ignore file */

import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { IsOptional } from 'class-validator';

import { ToBigNumber } from '~/common/decorators/transformation';
import { IsBigNumber } from '~/common/decorators/validation';
import { PaginatedParamsDto } from '~/common/dto/paginated-params.dto';

/**
 * Paging for an endpoint read from the middleware, whose `start` is a numeric offset
 */
export class MiddlewarePaginatedParamsDto extends PaginatedParamsDto {
  @IsOptional()
  @ToBigNumber()
  @IsBigNumber({ min: 0, integer: true })
  readonly start?: BigNumber;
}
