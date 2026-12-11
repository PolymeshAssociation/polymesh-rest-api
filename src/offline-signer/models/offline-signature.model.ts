/* istanbul ignore file */

import { ApiProperty } from '@nestjs/swagger';
import { TransactionPayload } from '@polymeshassociation/polymesh-sdk/types';
import { IsString, Matches } from 'class-validator';

import { SIGNATURE_FORMAT_MESSAGE, SIGNATURE_REGEX } from '~/transactions/dto/transaction.dto';

export class OfflineSignatureModel {
  @ApiProperty({
    description: 'The internal transaction ID',
  })
  @IsString()
  id: string;

  @ApiProperty({
    description: 'The signature for the transaction',
  })
  @IsString()
  @Matches(SIGNATURE_REGEX, { message: SIGNATURE_FORMAT_MESSAGE })
  readonly signature: string;

  @ApiProperty({
    description: 'The payload for the transaction',
  })
  @ApiProperty({
    description: 'The transaction payload for which the signature is for',
  })
  payload: TransactionPayload;

  constructor(model: OfflineSignatureModel) {
    Object.assign(this, model);
  }
}
