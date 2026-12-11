/* istanbul ignore file */

import { ApiProperty } from '@nestjs/swagger';
import { HistoricAgentOperation } from '@polymeshassociation/polymesh-sdk/types';
import { Type } from 'class-transformer';

import { EventIdentifierModel } from '~/common/models/event-identifier.model';

export class AgentOperationModel {
  @ApiProperty({
    description: 'DID of the Agent that performed the operation',
    example: '0x0600000000000000000000000000000000000000000000000000000000000000',
  })
  readonly did: string;

  @ApiProperty({
    description: 'The Asset Operation Event the operation triggered',
    type: EventIdentifierModel,
  })
  @Type(() => EventIdentifierModel)
  readonly event: EventIdentifierModel;

  constructor(data: HistoricAgentOperation) {
    const {
      identity: { did },
      event,
    } = data;
    Object.assign(this, {
      did,
      event: new EventIdentifierModel(event),
    });
  }
}
