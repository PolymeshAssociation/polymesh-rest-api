/* istanbul ignore file */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import Joi from 'joi';

import { AccountsModule } from '~/accounts/accounts.module';
import { AssetsModule } from '~/assets/assets.module';
import { AuthModule } from '~/auth/auth.module';
import { AuthStrategy } from '~/auth/strategies/strategies.consts';
import { AuthorizationsModule } from '~/authorizations/authorizations.module';
import { CheckpointsModule } from '~/checkpoints/checkpoints.module';
import { ClaimsModule } from '~/claims/claims.module';
import { AppConfigError } from '~/common/errors';
import { ComplianceModule } from '~/compliance/compliance.module';
import { CorporateActionsModule } from '~/corporate-actions/corporate-actions.module';
import { DeveloperTestingModule } from '~/developer-testing/developer-testing.module';
import { EventsModule } from '~/events/events.module';
import { IdentitiesModule } from '~/identities/identities.module';
import { MetadataModule } from '~/metadata/metadata.module';
import { MultiSigsModule } from '~/multi-sigs/multi-sigs.module';
import { NetworkModule } from '~/network/network.module';
import { NftsModule } from '~/nfts/nfts.module';
import { NotificationsModule } from '~/notifications/notifications.module';
import { OfferingsModule } from '~/offerings/offerings.module';
import { OfflineRecorderModule } from '~/offline-recorder/offline-recorder.module';
import { OfflineSignerModule } from '~/offline-signer/offline-signer.module';
import { OfflineStarterModule } from '~/offline-starter/offline-starter.module';
import { OfflineSubmitterModule } from '~/offline-submitter/offline-submitter.module';
import { PermissionGroupsModule } from '~/permission-groups/permission-groups.module';
import { PolymeshModule } from '~/polymesh/polymesh.module';
import { PortfoliosModule } from '~/portfolios/portfolios.module';
import { ScheduleModule } from '~/schedule/schedule.module';
import { SettlementsModule } from '~/settlements/settlements.module';
import { SignerManagementModule } from '~/signing/signer-management.module';
import { SigningModule } from '~/signing/signing.module';
import { SubscriptionsModule } from '~/subscriptions/subscriptions.module';
import { SubsidyModule } from '~/subsidy/subsidy.module';
import { TickerReservationsModule } from '~/ticker-reservations/ticker-reservations.module';
import { TransactionsModule } from '~/transactions/transactions.module';
import { UsersModule } from '~/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      validationSchema: Joi.object({
        PORT: Joi.number().default(3000),
        POLYMESH_NODE_URL: Joi.string().required(),
        POLYMESH_MIDDLEWARE_URL: Joi.string(),
        POLYMESH_MIDDLEWARE_API_KEY: Joi.string(),
        POLYMESH_MIDDLEWARE_V2_API_KEY: Joi.string(),
        SUBSCRIPTIONS_TTL: Joi.number().default(60000),
        SUBSCRIPTIONS_MAX_HANDSHAKE_TRIES: Joi.number().default(5),
        SUBSCRIPTIONS_HANDSHAKE_RETRY_INTERVAL: Joi.number().default(5000),
        NOTIFICATIONS_MAX_TRIES: Joi.number().default(5),
        NOTIFICATIONS_RETRY_INTERVAL: Joi.number().default(5000),
        NOTIFICATIONS_LEGITIMACY_SECRET: Joi.string().default(() => {
          if (process.env.NODE_ENV === 'production') {
            throw new AppConfigError(
              'NOTIFICATIONS_LEGITIMACY_SECRET',
              'must be set in a production environment'
            );
          }
          console.warn(
            'Defaulting to an insecure value for "NOTIFICATIONS_LEGITIMACY_SECRET". Webhook signatures will not be trustworthy'
          );
          return 'defaultSecret';
        }),
        WEBHOOK_ALLOW_PRIVATE_ADDRESSES: Joi.bool().default(false),
        TRANSACTIONS_SUBMIT_WATCH_TIMEOUT: Joi.number().integer().positive().allow(''),
        OFFLINE_SUBMITTER_WATCH_TIMEOUT: Joi.number().integer().positive().allow(''),
        LOCAL_SIGNERS: Joi.string().allow(''),
        LOCAL_MNEMONICS: Joi.string().allow(''),
        VAULT_TOKEN: Joi.string().allow(''),
        VAULT_URL: Joi.string().allow(''),
        DEVELOPER_SUDO_MNEMONIC: Joi.string().default('//Alice'),
        DEVELOPER_UTILS: Joi.bool().default(false),
        AUTH_MANAGEMENT_ENABLED: Joi.bool(),
        SIGNER_MANAGEMENT_ENABLED: Joi.bool(),
        API_KEYS: Joi.string().default(''),
        AUTH_STRATEGY: Joi.string().default(() => {
          if (process.env.NODE_ENV === 'production') {
            throw new AppConfigError('AUTH_STRATEGY', 'must be set in a production environment');
          }
          console.warn('Defaulting to "open" for "AUTH_STRATEGY"');
          return AuthStrategy.Open;
        }),
        ARTEMIS_PORT: Joi.number().default(5672),
        ARTEMIS_HOST: Joi.string(),
        ARTEMIS_USERNAME: Joi.string(),
        ARTEMIS_PASSWORD: Joi.string(),
      })
        .and('POLYMESH_MIDDLEWARE_URL', 'POLYMESH_MIDDLEWARE_API_KEY')
        .and('LOCAL_SIGNERS', 'LOCAL_MNEMONICS')
        .and('VAULT_TOKEN', 'VAULT_URL')
        .and('ARTEMIS_HOST', 'ARTEMIS_PASSWORD', 'ARTEMIS_USERNAME'),
    }),
    AssetsModule,
    TickerReservationsModule,
    PolymeshModule,
    IdentitiesModule,
    SettlementsModule,
    SigningModule,
    AuthorizationsModule,
    PortfoliosModule,
    ClaimsModule,
    OfferingsModule,
    CheckpointsModule,
    CorporateActionsModule,
    ComplianceModule,
    AccountsModule,
    SubscriptionsModule,
    TransactionsModule,
    EventsModule,
    NotificationsModule,
    ScheduleModule,
    NetworkModule,
    AuthModule.register(),
    UsersModule.register(),
    SignerManagementModule.register(),
    DeveloperTestingModule.register(),
    MetadataModule,
    SubsidyModule,
    NftsModule,
    OfflineSignerModule,
    OfflineSubmitterModule,
    OfflineStarterModule,
    OfflineRecorderModule,
    MultiSigsModule,
    PermissionGroupsModule,
  ],
})
export class AppModule {}
