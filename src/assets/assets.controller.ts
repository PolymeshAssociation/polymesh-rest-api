import { Body, Controller, Get, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import { Asset, Instruction } from '@polymeshassociation/polymesh-sdk/types';

import { AssetsService } from '~/assets/assets.service';
import { createAssetDetailsModel } from '~/assets/assets.util';
import { ApproveAllowanceDto } from '~/assets/dto/approve-allowance.dto';
import { AssetParamsDto } from '~/assets/dto/asset-params.dto';
import { ControllerTransferDto } from '~/assets/dto/controller-transfer.dto';
import { CreateAssetDto } from '~/assets/dto/create-asset.dto';
import { FundingRoundParamsDto } from '~/assets/dto/funding-round-params.dto';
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
import { AgentOperationModel } from '~/assets/models/agent-operation.model';
import { AssetDetailsModel } from '~/assets/models/asset-details.model';
import { AssetDocumentModel } from '~/assets/models/asset-document.model';
import { AssetStatModel } from '~/assets/models/asset-stat.model';
import { CreatedAssetModel } from '~/assets/models/created-asset.model';
import { IdentityBalanceModel } from '~/assets/models/identity-balance.model';
import { IssuedInFundingRoundModel } from '~/assets/models/issued-in-funding-round.model';
import { RequiredMediatorsModel } from '~/assets/models/required-mediators.model';
import { TransferFundsResultModel } from '~/assets/models/transfer-funds-result.model';
import { TransferRestrictionsModel } from '~/assets/models/transfer-restrictions.model';
import { TransferRestrictionsValueModel } from '~/assets/models/transfer-restrictions-values.model';
import { VenueFilteringDetailsModel } from '~/assets/models/venue-filtering-details.model';
import { authorizationRequestResolver } from '~/authorizations/authorizations.util';
import { CreatedAuthorizationRequestModel } from '~/authorizations/models/created-authorization-request.model';
import {
  ApiArrayResponse,
  ApiTransactionFailedResponse,
  ApiTransactionResponse,
} from '~/common/decorators/';
import { MiddlewarePaginatedParamsDto } from '~/common/dto/middleware-paginated-params.dto';
import { PaginatedParamsDto } from '~/common/dto/paginated-params.dto';
import { TransactionBaseDto } from '~/common/dto/transaction-base-dto';
import { TransactionOptionsDto } from '~/common/dto/transaction-options.dto';
import { TransferOwnershipDto } from '~/common/dto/transfer-ownership.dto';
import { PaginatedResultsModel } from '~/common/models/paginated-results.model';
import { TransactionQueueModel } from '~/common/models/transaction-queue.model';
import { handleServiceResult, TransactionResolver, TransactionResponseModel } from '~/common/utils';
import { MetadataService } from '~/metadata/metadata.service';
import { GlobalMetadataModel } from '~/metadata/models/global-metadata.model';

@ApiTags('assets')
@Controller('assets')
export class AssetsController {
  constructor(
    private readonly assetsService: AssetsService,
    private readonly metadataService: MetadataService
  ) {}

  @ApiTags('metadata')
  @ApiTags('nfts')
  @ApiOperation({
    summary: 'Fetch an Global Asset Metadata',
    description: 'This endpoint retrieves all the Asset Global Metadata on chain',
  })
  @ApiOkResponse({
    description: 'List of Asset Global Metadata which includes id, name and specs',
    isArray: true,
    type: GlobalMetadataModel,
  })
  @Get('global-metadata')
  public async getGlobalMetadataKeys(): Promise<GlobalMetadataModel[]> {
    const result = await this.metadataService.findGlobalKeys();

    return result.map(globalKey => new GlobalMetadataModel(globalKey));
  }

  @ApiOperation({
    summary: 'Transfer funds between asset holders',
    description:
      'Transfers fungible tokens or NFTs between asset holders (accounts or portfolios). The holders may belong to different Identities, in which case a settlement Instruction is created and auto affirmed on behalf of the sender. It settles in the same transaction if the receiving Identity affirms automatically, otherwise the returned Instruction is left pending the receiver affirmation',
  })
  @ApiTransactionResponse({
    description:
      'Details about the transaction, along with the pending Instruction if the transfer did not settle immediately',
    type: TransferFundsResultModel,
  })
  @Post('transfer-funds')
  public async transferFunds(@Body() params: TransferFundsDto): Promise<TransactionResponseModel> {
    const result = await this.assetsService.transferFunds(params);

    const resolver: TransactionResolver<Instruction | undefined> = ({
      result: instruction,
      transactions,
      details,
    }) => new TransferFundsResultModel({ instruction, transactions, details });

    return handleServiceResult(result, resolver);
  }

  @ApiTags('nfts')
  @ApiOperation({
    summary: 'Fetch Asset details',
    description: 'This endpoint will provide the basic details of an Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose details are to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiOkResponse({
    description: 'Basic details of the Asset',
    type: AssetDetailsModel,
  })
  @Get(':asset')
  public async getDetails(@Param() { asset }: AssetParamsDto): Promise<AssetDetailsModel> {
    const result = await this.assetsService.findOne(asset);

    return createAssetDetailsModel(result);
  }

  @ApiOperation({
    summary: 'Fetch a list of Asset holders',
    description:
      'This endpoint will provide the list of Asset holders along with their current balance',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose holders are to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiQuery({
    name: 'size',
    description: 'The number of Asset holders to be fetched',
    type: 'string',
    required: false,
    example: '10',
  })
  @ApiQuery({
    name: 'start',
    description: 'Start key from which Asset holders are to be fetched',
    type: 'string',
    required: false,
  })
  @ApiArrayResponse(IdentityBalanceModel, {
    description: 'List of Asset holders, each consisting of a DID and their current Asset balance',
    paginated: true,
  })
  @Get(':asset/holders')
  public async getHolders(
    @Param() { asset }: AssetParamsDto,
    @Query() { size, start }: PaginatedParamsDto
  ): Promise<PaginatedResultsModel<IdentityBalanceModel>> {
    const {
      data,
      count: total,
      next,
    } = await this.assetsService.findHolders(asset, size, start?.toString());

    return new PaginatedResultsModel({
      results: data.map(
        ({ identity, balance }) =>
          new IdentityBalanceModel({
            identity: identity.did,
            balance,
          })
      ),
      total,
      next,
    });
  }

  @ApiTags('nfts')
  @ApiOperation({
    summary: 'Fetch a list of Asset documents',
    description: 'This endpoint will provide the list of documents attached to an Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose attached documents are to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiQuery({
    name: 'size',
    description: 'The number of documents to be fetched',
    type: 'string',
    required: false,
    example: '10',
  })
  @ApiQuery({
    name: 'start',
    description: 'Start key from which documents are to be fetched',
    type: 'string',
    required: false,
    example: 'START_KEY',
  })
  @ApiArrayResponse(AssetDocumentModel, {
    description: 'List of documents attached to the Asset',
    paginated: true,
  })
  @Get(':asset/documents')
  public async getDocuments(
    @Param() { asset }: AssetParamsDto,
    @Query() { size, start }: PaginatedParamsDto
  ): Promise<PaginatedResultsModel<AssetDocumentModel>> {
    const {
      data,
      count: total,
      next,
    } = await this.assetsService.findDocuments(asset, size, start?.toString());

    return new PaginatedResultsModel({
      results: data.map(
        ({ name, uri, contentHash, type, filedAt }) =>
          new AssetDocumentModel({
            name,
            uri,
            contentHash,
            type,
            filedAt,
          })
      ),
      total,
      next,
    });
  }

  @ApiTags('nfts')
  @ApiOperation({
    summary: 'Set a list of Documents for an Asset',
    description:
      'This endpoint assigns a new list of Documents to the Asset by replacing the existing list of Documents with the ones passed in the body',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose documents are to be updated',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiOkResponse({
    description: 'Details of the transaction',
  })
  @ApiNotFoundResponse({
    description: 'Asset was not found',
  })
  @ApiBadRequestResponse({
    description: 'The supplied Document list is equal to the current one',
  })
  @Post(':asset/documents/set')
  public async setDocuments(
    @Param() { asset }: AssetParamsDto,
    @Body() setAssetDocumentsDto: SetAssetDocumentsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.setDocuments(asset, setAssetDocumentsDto);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Enable venue filtering for an Asset',
    description:
      'When enabled, only explicitly allowed venues can create instructions for the Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose venue filtering will be enabled',
    type: 'string',
  })
  @ApiTransactionResponse({
    description: 'Details of the transaction',
    type: TransactionQueueModel,
  })
  @Post(':asset/venue-filtering/enable')
  public async enableVenueFiltering(
    @Param() { asset }: AssetParamsDto,
    @Body() transactionBaseDto: TransactionBaseDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.enableVenueFiltering(asset, transactionBaseDto);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Disable venue filtering for an Asset',
    description: 'When disabled, any venue can create instructions for the Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose venue filtering will be disabled',
    type: 'string',
  })
  @ApiTransactionResponse({
    description: 'Details of the transaction',
    type: TransactionQueueModel,
  })
  @Post(':asset/venue-filtering/disable')
  public async disableVenueFiltering(
    @Param() { asset }: AssetParamsDto,
    @Body() transactionBaseDto: TransactionBaseDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.disableVenueFiltering(asset, transactionBaseDto);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Allow specific venues to settle instructions for an Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose venue allowlist will be updated',
    type: 'string',
  })
  @ApiTransactionResponse({
    description: 'Details of the transaction',
    type: TransactionQueueModel,
  })
  @Post(':asset/venue-filtering/allow')
  public async allowVenues(
    @Param() { asset }: AssetParamsDto,
    @Body() venueIdsDto: VenueIdsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.allowVenues(asset, venueIdsDto);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Disallow specific venues from settling instructions for an Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose venue allowlist will be updated',
    type: 'string',
  })
  @ApiTransactionResponse({
    description: 'Details of the transaction',
    type: TransactionQueueModel,
  })
  @Post(':asset/venue-filtering/disallow')
  public async disallowVenues(
    @Param() { asset }: AssetParamsDto,
    @Body() venueIdsDto: VenueIdsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.disallowVenues(asset, venueIdsDto);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Get venue filtering details for an Asset',
    description:
      'Returns the current filtering status alongside the allowed and disallowed venue identifiers',
  })
  @ApiParam({
    name: 'asset',
    description:
      'The Asset (Ticker/Asset ID) whose venue filtering configuration will be retrieved',
    type: 'string',
  })
  @ApiOkResponse({
    description: 'Venue filtering configuration for the Asset',
    type: VenueFilteringDetailsModel,
  })
  @Get(':asset/venue-filtering')
  public async getVenueFilteringDetails(
    @Param() { asset }: AssetParamsDto
  ): Promise<VenueFilteringDetailsModel> {
    const details = await this.assetsService.getVenueFilteringDetails(asset);

    return new VenueFilteringDetailsModel(details);
  }

  @ApiOperation({
    summary: 'Issue more of an Asset',
    description: 'This endpoint issues more of a given Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to issue',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @Post(':asset/issue')
  public async issue(
    @Param() { asset }: AssetParamsDto,
    @Body() params: IssueDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.issue(asset, params);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Create an Asset',
    description: 'This endpoint allows for the creation of new assets',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The ticker reservation does not exist',
  })
  @ApiGoneResponse({
    description: 'The ticker has already been used to create an asset',
  })
  @Post('create')
  public async createAsset(@Body() params: CreateAssetDto): Promise<TransactionResponseModel> {
    const result = await this.assetsService.createAsset(params);

    const resolver: TransactionResolver<Asset> = ({ result: asset, transactions, details }) =>
      new CreatedAssetModel({
        asset,
        transactions,
        details,
      });

    return handleServiceResult(result, resolver);
  }

  @ApiOperation({
    summary: 'Transfer ownership of an Asset',
    description:
      'This endpoint transfers ownership of the Asset to a `target` Identity. This generates an authorization request that must be accepted by the `target` Identity',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose ownership is to be transferred',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Newly created Authorization Request along with transaction details',
    type: CreatedAuthorizationRequestModel,
  })
  @Post('/:asset/transfer-ownership')
  public async transferOwnership(
    @Param() { asset }: AssetParamsDto,
    @Body() params: TransferOwnershipDto
  ): Promise<TransactionResponseModel> {
    const serviceResult = await this.assetsService.transferOwnership(asset, params);

    return handleServiceResult(serviceResult, authorizationRequestResolver);
  }

  @ApiOperation({
    summary: 'Redeem Asset tokens',
    description:
      "This endpoint allows to redeem (burn) an amount of an Asset tokens. These tokens are removed from Signer's Default Portfolio",
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @ApiUnprocessableEntityResponse({
    description:
      "The amount to be redeemed is larger than the free balance in the Signer's Default Portfolio",
  })
  @Post(':asset/redeem')
  public async redeem(
    @Param() { asset }: AssetParamsDto,
    @Body() params: RedeemTokensDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.redeem(asset, params);
    return handleServiceResult(result);
  }

  @ApiTags('nfts')
  @ApiOperation({
    summary: 'Freeze transfers for an Asset',
    description:
      'This endpoint submits a transaction that causes the Asset to become frozen. This means that it cannot be transferred or minted until it is unfrozen',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to freeze',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @ApiUnprocessableEntityResponse({
    description: 'The Asset is already frozen',
  })
  @Post(':asset/freeze')
  public async freeze(
    @Param() { asset }: AssetParamsDto,
    @Body() transactionBaseDto: TransactionBaseDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.freeze(asset, transactionBaseDto);
    return handleServiceResult(result);
  }

  @ApiTags('nfts')
  @ApiOperation({
    summary: 'Unfreeze transfers for an Asset',
    description:
      'This endpoint submits a transaction that unfreezes the Asset. This means that transfers and minting can be performed until it is frozen again',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to unfreeze',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @ApiUnprocessableEntityResponse({
    description: 'The Asset is already unfrozen',
  })
  @Post(':asset/unfreeze')
  public async unfreeze(
    @Param() { asset }: AssetParamsDto,
    @Body() transactionBaseDto: TransactionBaseDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.unfreeze(asset, transactionBaseDto);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Controller Transfer',
    description:
      'This endpoint forces a transfer from the `origin` Portfolio to the signer’s Default Portfolio',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to be transferred',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @ApiUnprocessableEntityResponse({
    description: 'The `origin` Portfolio does not have enough free balance for the transfer',
  })
  @Post(':asset/controller-transfer')
  public async controllerTransfer(
    @Param() { asset }: AssetParamsDto,
    @Body() params: ControllerTransferDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.controllerTransfer(asset, params);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Approve fungible asset allowance',
    description: 'Approves a spender account allowance for transferring fungible asset tokens',
  })
  @ApiParam({
    name: 'asset',
    description: 'The fungible Asset (Ticker/Asset ID)',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @Post(':asset/allowance/approve')
  public async approveAllowance(
    @Param() { asset }: AssetParamsDto,
    @Body() params: ApproveAllowanceDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.approveAllowance(asset, params);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Get fungible asset allowance',
    description: 'Retrieves the allowance amount approved by an owner for a spender account',
  })
  @ApiParam({
    name: 'asset',
    description: 'The fungible Asset (Ticker/Asset ID)',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiOkResponse({
    description: 'Allowance amount approved for the spender',
    type: 'string',
    example: '1000',
  })
  @Get(':asset/allowance')
  public async getAllowance(
    @Param() { asset }: AssetParamsDto,
    @Query() params: GetAllowanceParamsDto
  ): Promise<string> {
    const allowance = await this.assetsService.getAllowance(asset, params);
    return allowance.toString();
  }

  @ApiOperation({
    summary: "Fetch an Asset's operation history",
    description:
      "This endpoint provides a list of events triggered by transactions performed by various agent Identities, related to the Asset's configuration",
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose operation history is to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiQuery({
    name: 'size',
    description: 'The number of operations to be fetched',
    type: 'string',
    required: false,
    example: '10',
  })
  @ApiQuery({
    name: 'start',
    description: 'The number of operations to skip, as given in `next` of the previous page',
    type: 'string',
    required: false,
    example: '0',
  })
  @ApiArrayResponse(AgentOperationModel, {
    description: 'List of operations, each with the agent Identity who performed it',
    paginated: true,
  })
  @Get(':asset/operations')
  public async getOperationHistory(
    @Param() { asset }: AssetParamsDto,
    @Query() { size, start }: MiddlewarePaginatedParamsDto
  ): Promise<PaginatedResultsModel<AgentOperationModel>> {
    const { data, count, next } = await this.assetsService.getOperationHistory(
      asset,
      size,
      start ?? new BigNumber(0)
    );

    return new PaginatedResultsModel({
      results: data.map(agentOperation => new AgentOperationModel(agentOperation)),
      total: count,
      next,
    });
  }

  @ApiOperation({
    summary: "Fetch an Asset's required mediators",
    description:
      'This endpoint provides a list of required mediators for the asset. These identities must affirm any instruction involving the asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose required mediators is to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiOkResponse({
    description: 'The required mediators for the asset',
    type: RequiredMediatorsModel,
  })
  @Get(':asset/required-mediators')
  public async getRequiredMediators(
    @Param() { asset }: AssetParamsDto
  ): Promise<RequiredMediatorsModel> {
    const mediatorIdentities = await this.assetsService.getRequiredMediators(asset);
    const mediators = mediatorIdentities.map(({ did }) => did);

    return new RequiredMediatorsModel({ mediators });
  }

  @ApiOperation({
    summary: 'Get the total amount issued in a funding round',
    description:
      'This endpoint returns the total amount of the Asset issued in the given funding round',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose issued amount is to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiParam({
    name: 'round',
    description: 'The name of the funding round',
    type: 'string',
    example: 'Series A',
  })
  @ApiOkResponse({
    description: 'The total amount of the Asset issued in the funding round',
    type: IssuedInFundingRoundModel,
  })
  @Get(':asset/funding-rounds/:round/issued')
  public async getIssuedInFundingRound(
    @Param() { asset, round }: FundingRoundParamsDto
  ): Promise<IssuedInFundingRoundModel> {
    const issued = await this.assetsService.getIssuedInFundingRound(asset, round);

    return new IssuedInFundingRoundModel({ fundingRound: round, issued });
  }

  @ApiOperation({
    summary: 'Add required mediators',
    description:
      'This endpoint adds required mediators for an asset. These identities will need to affirm instructions involving this asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to set required mediators for',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @Post(':asset/add-required-mediators')
  public async addRequiredMediators(
    @Param() { asset }: AssetParamsDto,
    @Body() params: RequiredMediatorsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.addRequiredMediators(asset, params);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Remove required mediators',
    description: 'This endpoint removes required mediators for an asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to set required mediators for',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @Post(':asset/remove-required-mediators')
  public async removeRequiredMediators(
    @Param() { asset }: AssetParamsDto,
    @Body() params: RequiredMediatorsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.removeRequiredMediators(asset, params);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Pre-approve receiving an asset',
    description: 'This endpoint enables automatic affirmation when receiving the asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to pre-approve',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @ApiBadRequestResponse({
    description: 'The signing identity has already pre-approved the asset',
  })
  @Post(':asset/pre-approve')
  public async preApprove(
    @Param() { asset }: AssetParamsDto,
    @Body() params: TransactionBaseDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.preApprove(asset, params);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Remove pre-approve receiving an asset',
    description: 'This endpoint disables automatic affirmation when receiving the asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to remove pre-approval for',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @ApiBadRequestResponse({
    description: 'The asset is not pre-approved for the signing identity',
  })
  @Post(':asset/remove-pre-approval')
  public async removePreApproval(
    @Param() { asset }: AssetParamsDto,
    @Body() params: TransactionBaseDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.removePreApproval(asset, params);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Link a ticker to an Asset',
    description: 'This endpoint allows linking a ticker to an existing Asset',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @ApiUnprocessableEntityResponse({
    description: 'Ticker is already linked with another asset',
  })
  @Post(':asset/link-ticker')
  public async linkTicker(
    @Param() { asset }: AssetParamsDto,
    @Body() params: LinkTickerDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.linkTickerToAsset(asset, params);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Unlink a ticker from an Asset',
    description: 'This endpoint allows unlinking a ticker from an existing Asset',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @Post(':asset/unlink-ticker')
  public async unlinkTicker(
    @Param() { asset }: AssetParamsDto,
    @Body() params: TransactionBaseDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.unlinkTickerFromAsset(asset, params);
    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: "Fetch an Asset's transfer restrictions",
    description: 'This endpoint provides a list of transfer restrictions for the asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose transfer restrictions is to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiOkResponse({
    description: 'The active transfer restrictions for the asset',
    type: TransferRestrictionsModel,
  })
  @Get(':asset/transfer-restrictions')
  public async getTransferRestrictions(
    @Param() { asset }: AssetParamsDto
  ): Promise<TransferRestrictionsModel> {
    const transferRestrictions = await this.assetsService.getTransferRestrictions(asset);

    return new TransferRestrictionsModel(transferRestrictions);
  }

  @ApiOperation({
    summary: "Fetch an Asset's transfer restrictions",
    description: 'This endpoint provides a list of transfer restrictions for the asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose transfer restrictions is to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiOkResponse({
    description: 'The transfer restrictions for the asset',
    type: TransferRestrictionsValueModel,
    isArray: true,
  })
  @Get(':asset/transfer-restrictions/values')
  public async getTransferRestrictionValues(
    @Param() { asset }: AssetParamsDto
  ): Promise<TransferRestrictionsValueModel[]> {
    const transferRestrictions = await this.assetsService.getTransferRestrictionValues(asset);

    return transferRestrictions.map(
      transferRestriction => new TransferRestrictionsValueModel(transferRestriction)
    );
  }

  @ApiOperation({
    summary: 'Set transfer restrictions for an Asset',
    description: 'This endpoint sets transfer restrictions for an Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to set transfer restrictions for',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiTransactionFailedResponse({
    [HttpStatus.NOT_FOUND]: [
      'Some of the supplied Identity IDs do not exist',
      'The Asset does not exist',
    ],
    [HttpStatus.UNAUTHORIZED]: [
      'The signing identity does not have the required permissions to set transfer restrictions',
    ],
  })
  @Post(':asset/transfer-restrictions/set')
  public async setTransferRestrictions(
    @Param() { asset }: AssetParamsDto,
    @Body() params: SetTransferRestrictionsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.setTransferRestrictions(asset, params);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Add transfer restrictions for an Asset',
    description: 'This endpoint adds transfer restrictions for an Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to add transfer restrictions for',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiTransactionFailedResponse({
    [HttpStatus.NOT_FOUND]: [
      'Some of the supplied Identity IDs do not exist',
      'The Asset does not exist',
    ],
    [HttpStatus.UNAUTHORIZED]: [
      'The signing identity does not have the required permissions to set transfer restrictions',
    ],
    [HttpStatus.BAD_REQUEST]: ['The supplied transfer restrictions are already set for the Asset'],
  })
  @Post(':asset/transfer-restrictions/add')
  public async addTransferRestrictions(
    @Param() { asset }: AssetParamsDto,
    @Body() params: SetTransferRestrictionsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.addTransferRestrictions(asset, params);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Remove all transfer restrictions for an Asset',
    description:
      'This endpoint provides a shorthand method for removing all transfer restrictions for an Asset',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to remove all transfer restrictions for',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiTransactionFailedResponse({
    [HttpStatus.NOT_FOUND]: ['The Asset does not exist'],
    [HttpStatus.UNAUTHORIZED]: [
      'The signing identity does not have the required permissions to set transfer restrictions',
    ],
  })
  @Post(':asset/transfer-restrictions/remove')
  public async removeTransferRestrictions(
    @Param() { asset }: AssetParamsDto,
    @Body() params: TransactionOptionsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.removeTransferRestrictions(asset, params);

    return handleServiceResult(result);
  }

  @ApiOperation({
    summary: 'Fetch transfer restriction statistics',
    description:
      'This endpoint provides the list of enabled statistics used for transfer restrictions',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) whose statistics are to be fetched',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiOkResponse({
    description: 'List of enabled statistics for the asset',
    type: AssetStatModel,
    isArray: true,
  })
  @Get(':asset/transfer-restrictions/stats')
  public async getStats(@Param() { asset }: AssetParamsDto): Promise<AssetStatModel[]> {
    const stats = await this.assetsService.getStats(asset);

    return stats.map(stat => new AssetStatModel(stat));
  }

  @ApiOperation({
    summary: 'Set transfer restriction statistics for an Asset',
    description: 'This endpoint enables statistics that can be referenced by transfer restrictions',
  })
  @ApiParam({
    name: 'asset',
    description: 'The Asset (Ticker/Asset ID) to set statistics for',
    type: 'string',
    example: '3616b82e-8e10-80ae-dc95-2ea28b9db8b3',
  })
  @ApiTransactionResponse({
    description: 'Details about the transaction',
    type: TransactionQueueModel,
  })
  @ApiNotFoundResponse({
    description: 'The Asset does not exist',
  })
  @Post(':asset/transfer-restrictions/stats/set')
  public async setStats(
    @Param() { asset }: AssetParamsDto,
    @Body() params: SetStatsDto
  ): Promise<TransactionResponseModel> {
    const result = await this.assetsService.setStats(asset, params);

    return handleServiceResult(result);
  }
}
