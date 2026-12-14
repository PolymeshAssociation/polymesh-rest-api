import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { DatastoreModule } from '~/datastore/datastore.module';
import { LoggerModule } from '~/logger/logger.module';
import { MessageModule } from '~/message/message.module';
import { OfflineSubmitterService } from '~/offline-submitter/offline-submitter.service';
import { PolymeshModule } from '~/polymesh/polymesh.module';
import transactionsConfig from '~/transactions/config/transactions.config';

@Module({
  imports: [
    MessageModule.registerAsync(),
    DatastoreModule.registerAsync(),
    PolymeshModule,
    LoggerModule,
    ConfigModule.forFeature(transactionsConfig),
  ],
  providers: [OfflineSubmitterService],
})
export class OfflineSubmitterModule {}
