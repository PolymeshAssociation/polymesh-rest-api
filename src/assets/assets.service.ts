import { Injectable } from '@nestjs/common';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import {
  ActiveTransferRestrictions,
  Asset,
  AssetDocument,
  AssetStat,
  AuthorizationRequest,
  FungibleAsset,
  HistoricAgentOperation,
  Identity,
  IdentityBalance,
  Instruction,
  NftCollection,
  ResultSet,
  TransferRestrictionParams,
  TransferRestrictionStatValues,
} from '@polymeshassociation/polymesh-sdk/types';

import {
  ensureStatsBigNumberConversion,
  isSameRestriction,
  normalizeExistingRestrictions,
  transferRestrictionsDtoToRestrictions,
} from '~/assets/assets.util';
import { ApproveAllowanceDto } from '~/assets/dto/approve-allowance.dto';
import { ControllerTransferDto } from '~/assets/dto/controller-transfer.dto';
import { CreateAssetDto } from '~/assets/dto/create-asset.dto';
import { GetAllowanceParamsDto } from '~/assets/dto/get-allowance-params.dto';
import { IssueDto } from '~/assets/dto/issue.dto';
import { LinkTickerDto } from '~/assets/dto/link-ticker.dto';
import { RedeemTokensDto } from '~/assets/dto/redeem-tokens.dto';
import { RequiredMediatorsDto } from '~/assets/dto/required-mediators.dto';
import { SetAssetDocumentsDto } from '~/assets/dto/set-asset-documents.dto';
import { TransferFundsDto } from '~/assets/dto/transfer-funds.dto';
import { SetStatsDto } from '~/assets/dto/transfer-restrictions/set-stats.dto';
import { SetTransferRestrictionsDto } from '~/assets/dto/transfer-restrictions/set-transfer-restrictions.dto';
import { VenueIdsDto } from '~/assets/dto/venue-ids.dto';
import { isAssetId } from '~/common/decorators';
import { TransactionBaseDto } from '~/common/dto/transaction-base-dto';
import { TransactionOptionsDto } from '~/common/dto/transaction-options.dto';
import { TransferOwnershipDto } from '~/common/dto/transfer-ownership.dto';
import { AppNotFoundError, AppValidationError } from '~/common/errors';
import { extractTxOptions, ServiceReturn } from '~/common/utils';
import { IdentitiesService } from '~/identities/identities.service';
import { PolymeshService } from '~/polymesh/polymesh.service';
import { toPortfolioId } from '~/portfolios/portfolios.util';
import { TransactionsService } from '~/transactions/transactions.service';
import { handleSdkError } from '~/transactions/transactions.util';

@Injectable()
export class AssetsService {
  constructor(
    private readonly polymeshService: PolymeshService,
    private readonly transactionsService: TransactionsService,
    private readonly identitiesService: IdentitiesService
  ) {}

  public async findOne(asset: string): Promise<Asset> {
    let getAssetPromise;
    if (isAssetId(asset)) {
      getAssetPromise = this.polymeshService.polymeshApi.assets.getAsset({ assetId: asset });
    } else {
      getAssetPromise = this.polymeshService.polymeshApi.assets.getAsset({ ticker: asset });
    }
    return await getAssetPromise.catch(error => {
      throw handleSdkError(error);
    });
  }

  public async findFungible(asset: string): Promise<FungibleAsset> {
    let getAssetPromise;
    if (isAssetId(asset)) {
      getAssetPromise = this.polymeshService.polymeshApi.assets.getFungibleAsset({
        assetId: asset,
      });
    } else {
      getAssetPromise = this.polymeshService.polymeshApi.assets.getFungibleAsset({ ticker: asset });
    }
    return await getAssetPromise.catch(error => {
      throw handleSdkError(error);
    });
  }

  public async findAllByOwner(owner: string): Promise<(FungibleAsset | NftCollection)[]> {
    const {
      polymeshService: { polymeshApi },
    } = this;
    const isDidValid = await polymeshApi.identities.isIdentityValid({ identity: owner });

    if (!isDidValid) {
      throw new AppNotFoundError(owner, 'identity');
    }

    return polymeshApi.assets.getAssets({ owner });
  }

  public async findHolders(
    assetInput: string,
    size: BigNumber,
    start?: string
  ): Promise<ResultSet<IdentityBalance>> {
    const asset = await this.findFungible(assetInput);

    return asset.assetHolders.get({ size, start });
  }

  public async findDocuments(
    assetInput: string,
    size: BigNumber,
    start?: string
  ): Promise<ResultSet<AssetDocument>> {
    const asset = await this.findOne(assetInput);
    return asset.documents.get({ size, start });
  }

  public async setDocuments(assetInput: string, params: SetAssetDocumentsDto): ServiceReturn<void> {
    const {
      documents: { set },
    } = await this.findOne(assetInput);
    const { options, args } = extractTxOptions(params);

    return this.transactionsService.submit(set, args, options);
  }

  public async enableVenueFiltering(
    assetInput: string,
    params: TransactionBaseDto
  ): ServiceReturn<void> {
    const { options } = extractTxOptions(params);
    const asset = await this.findOne(assetInput);

    return this.transactionsService.submit(asset.setVenueFiltering, { enabled: true }, options);
  }

  public async disableVenueFiltering(
    assetInput: string,
    params: TransactionBaseDto
  ): ServiceReturn<void> {
    const { options } = extractTxOptions(params);
    const asset = await this.findOne(assetInput);

    return this.transactionsService.submit(asset.setVenueFiltering, { enabled: false }, options);
  }

  public async allowVenues(assetInput: string, params: VenueIdsDto): ServiceReturn<void> {
    const {
      options,
      args: { venues },
    } = extractTxOptions(params);
    const asset = await this.findOne(assetInput);

    return this.transactionsService.submit(
      asset.setVenueFiltering,
      { allowedVenues: venues },
      options
    );
  }

  public async disallowVenues(assetInput: string, params: VenueIdsDto): ServiceReturn<void> {
    const {
      options,
      args: { venues },
    } = extractTxOptions(params);
    const asset = await this.findOne(assetInput);

    return this.transactionsService.submit(
      asset.setVenueFiltering,
      { disallowedVenues: venues },
      options
    );
  }

  public async getVenueFilteringDetails(
    assetInput: string
  ): Promise<{ isEnabled: boolean; allowedVenues: BigNumber[]; disallowedVenues: BigNumber[] }> {
    const asset = await this.findOne(assetInput);

    try {
      const { isEnabled, allowedVenues } = await asset.getVenueFilteringDetails();

      return {
        isEnabled,
        allowedVenues: allowedVenues.map(({ id }) => id),
        disallowedVenues: [],
      };
    } catch (error) {
      throw handleSdkError(error);
    }
  }

  public async createAsset(params: CreateAssetDto): ServiceReturn<FungibleAsset> {
    const { options, args } = extractTxOptions(params);

    const createAsset = this.polymeshService.polymeshApi.assets.createAsset;
    return this.transactionsService.submit(createAsset, args, options);
  }

  public async issue(assetInput: string, params: IssueDto): ServiceReturn<FungibleAsset> {
    const { options, args } = extractTxOptions(params);
    const asset = await this.findFungible(assetInput);

    return this.transactionsService.submit(asset.issuance.issue, args, options);
  }

  public async transferOwnership(
    assetInput: string,
    params: TransferOwnershipDto
  ): ServiceReturn<AuthorizationRequest> {
    const { options, args } = extractTxOptions(params);

    const { transferOwnership } = await this.findOne(assetInput);
    return this.transactionsService.submit(transferOwnership, args, options);
  }

  public async redeem(assetInput: string, params: RedeemTokensDto): ServiceReturn<void> {
    const { options, args } = extractTxOptions(params);

    const { redeem } = await this.findFungible(assetInput);

    const redeemParams = args.fromAccount
      ? { amount: args.amount, fromAccount: args.fromAccount }
      : { amount: args.amount, from: toPortfolioId(args.from ?? new BigNumber(0)) };

    return this.transactionsService.submit(redeem, redeemParams, options);
  }

  public async freeze(
    assetInput: string,
    transactionBaseDto: TransactionBaseDto
  ): ServiceReturn<void> {
    const { options } = extractTxOptions(transactionBaseDto);
    const asset = await this.findOne(assetInput);

    return this.transactionsService.submit(asset.freeze, {}, options);
  }

  public async unfreeze(
    assetInput: string,
    transactionBaseDto: TransactionBaseDto
  ): ServiceReturn<void> {
    const { options } = extractTxOptions(transactionBaseDto);
    const asset = await this.findOne(assetInput);

    return this.transactionsService.submit(asset.unfreeze, {}, options);
  }

  public async controllerTransfer(
    assetInput: string,
    params: ControllerTransferDto
  ): ServiceReturn<void> {
    const {
      options,
      args: { origin, amount, destination },
    } = extractTxOptions(params);
    const { controllerTransfer } = await this.findFungible(assetInput);

    return this.transactionsService.submit(
      controllerTransfer,
      {
        originPortfolio: origin.toPortfolioLike(),
        amount,
        ...(destination ? { destination: destination.toAssetHolderLike() } : {}),
      },
      options
    );
  }

  public async transferFunds(params: TransferFundsDto): ServiceReturn<Instruction | undefined> {
    const { options, args } = extractTxOptions(params);
    const { from, to, asset, amount, nfts, memo } = args;

    const transferParams = amount
      ? {
          from: from.toAssetHolderLike(),
          to: to.toAssetHolderLike(),
          asset,
          amount,
          ...(memo ? { memo } : {}),
        }
      : {
          from: from.toAssetHolderLike(),
          to: to.toAssetHolderLike(),
          asset,
          nfts: nfts!,
          ...(memo ? { memo } : {}),
        };

    const { transferFunds } = this.polymeshService.polymeshApi.assets;

    return this.transactionsService.submit(transferFunds, transferParams, options);
  }

  public async approveAllowance(
    assetInput: string,
    params: ApproveAllowanceDto
  ): ServiceReturn<void> {
    const { options, args } = extractTxOptions(params);
    const fungible = await this.findFungible(assetInput);

    return this.transactionsService.submit(fungible.approveAllowance, args, options);
  }

  public async getAllowance(
    assetInput: string,
    { owner, spender }: GetAllowanceParamsDto
  ): Promise<BigNumber> {
    const fungible = await this.findFungible(assetInput);

    return fungible.getAllowance({ owner, spender }).catch(error => {
      throw handleSdkError(error);
    });
  }

  public async getOperationHistory(
    assetInput: string,
    size: BigNumber,
    start?: BigNumber
  ): Promise<ResultSet<HistoricAgentOperation>> {
    const asset = await this.findFungible(assetInput);
    return asset.getOperationHistory({ size, start }).catch(error => {
      throw handleSdkError(error);
    });
  }

  public async getRequiredMediators(assetInput: string): Promise<Identity[]> {
    const asset = await this.findOne(assetInput);
    return asset.getRequiredMediators().catch(error => {
      throw handleSdkError(error);
    });
  }

  public async getIssuedInFundingRound(
    assetInput: string,
    fundingRound: string
  ): Promise<BigNumber> {
    const asset = await this.findOne(assetInput);
    return asset.getIssuedInFundingRound(fundingRound);
  }

  public async addRequiredMediators(
    assetInput: string,
    params: RequiredMediatorsDto
  ): ServiceReturn<void> {
    const {
      options,
      args: { mediators },
    } = extractTxOptions(params);
    const { addRequiredMediators } = await this.findOne(assetInput);

    return this.transactionsService.submit(addRequiredMediators, { mediators }, options);
  }

  public async removeRequiredMediators(
    assetInput: string,
    params: RequiredMediatorsDto
  ): ServiceReturn<void> {
    const {
      options,
      args: { mediators },
    } = extractTxOptions(params);
    const { removeRequiredMediators } = await this.findOne(assetInput);

    return this.transactionsService.submit(removeRequiredMediators, { mediators }, options);
  }

  public async preApprove(assetInput: string, params: TransactionBaseDto): ServiceReturn<void> {
    const { options } = extractTxOptions(params);

    const {
      settlements: { preApprove },
    } = await this.findOne(assetInput);

    return this.transactionsService.submit(preApprove, {}, options);
  }

  public async removePreApproval(
    assetInput: string,
    params: TransactionBaseDto
  ): ServiceReturn<void> {
    const { options } = extractTxOptions(params);

    const {
      settlements: { removePreApproval },
    } = await this.findOne(assetInput);

    return this.transactionsService.submit(removePreApproval, {}, options);
  }

  public async linkTickerToAsset(assetInput: string, params: LinkTickerDto): ServiceReturn<void> {
    const { options, args } = extractTxOptions(params);

    const { linkTicker } = await this.findOne(assetInput);
    return this.transactionsService.submit(linkTicker, args, options);
  }

  public async unlinkTickerFromAsset(
    assetInput: string,
    params: TransactionBaseDto
  ): ServiceReturn<void> {
    const { options } = extractTxOptions(params);

    const { unlinkTicker } = await this.findOne(assetInput);
    return this.transactionsService.submit(unlinkTicker, {}, options);
  }

  public async getTransferRestrictions(assetInput: string): Promise<ActiveTransferRestrictions> {
    const asset = await this.findFungible(assetInput);

    return asset.transferRestrictions.getRestrictions();
  }

  public async getTransferRestrictionValues(
    assetInput: string
  ): Promise<TransferRestrictionStatValues[]> {
    const asset = await this.findFungible(assetInput);

    return asset.transferRestrictions.getValues();
  }

  public async setTransferRestrictions(
    assetInput: string,
    params: SetTransferRestrictionsDto
  ): ServiceReturn<void> {
    const { options, args } = extractTxOptions(params);
    const asset = await this.findFungible(assetInput);

    const restrictions = await transferRestrictionsDtoToRestrictions(args, did =>
      this.identitiesService.findOne(did)
    );

    return this.transactionsService.submit(
      asset.transferRestrictions.setRestrictions,
      { restrictions },
      options
    );
  }

  public async addTransferRestrictions(
    assetInput: string,
    params: SetTransferRestrictionsDto
  ): ServiceReturn<void> {
    const { options, args } = extractTxOptions(params);
    const asset = await this.findFungible(assetInput);

    const { restrictions: currentValueRestrictions } =
      await asset.transferRestrictions.getRestrictions();
    const currentRestrictions = normalizeExistingRestrictions(currentValueRestrictions);
    const newRestrictions = await transferRestrictionsDtoToRestrictions(args, did =>
      this.identitiesService.findOne(did)
    );

    const duplicates = newRestrictions.filter(nr =>
      currentRestrictions.some(er => isSameRestriction(er, nr))
    );

    if (duplicates.length) {
      throw new AppValidationError('One or more transfer restrictions already exist');
    }

    const restrictions = [
      ...currentRestrictions,
      ...newRestrictions,
    ] as TransferRestrictionParams['restrictions'];

    return this.transactionsService.submit(
      asset.transferRestrictions.setRestrictions,
      { restrictions },
      options
    );
  }

  public async removeTransferRestrictions(
    assetInput: string,
    options: TransactionOptionsDto
  ): ServiceReturn<void> {
    const asset = await this.findFungible(assetInput);

    return this.transactionsService.submit(
      asset.transferRestrictions.setRestrictions,
      { restrictions: [] },
      options
    );
  }

  public async getStats(assetInput: string): Promise<AssetStat[]> {
    const asset = await this.findFungible(assetInput);

    return asset.transferRestrictions.getStats();
  }

  public async setStats(assetInput: string, params: SetStatsDto): ServiceReturn<void> {
    const { options, args } = extractTxOptions(params);
    const asset = await this.findFungible(assetInput);

    return this.transactionsService.submit(
      asset.transferRestrictions.setStats,
      { stats: ensureStatsBigNumberConversion(args.stats) },
      options
    );
  }
}
