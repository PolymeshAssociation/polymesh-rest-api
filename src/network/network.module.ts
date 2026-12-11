/* istanbul ignore file */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { LoggerModule } from '~/logger/logger.module';
import { NetworkController } from '~/network/network.controller';
import { NetworkService } from '~/network/network.service';
import { PolymeshModule } from '~/polymesh/polymesh.module';
import transactionsConfig from '~/transactions/config/transactions.config';

/**
 * NetworkModule responsible for the exposing the SDK network namespace
 */
@Module({
  imports: [PolymeshModule, LoggerModule, ConfigModule.forFeature(transactionsConfig)],
  providers: [NetworkService],
  exports: [NetworkService],
  controllers: [NetworkController],
})
export class NetworkModule {}
