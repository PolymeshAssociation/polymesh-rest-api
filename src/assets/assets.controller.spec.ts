/* eslint-disable import/first */
const mockIsFungibleAsset = jest.fn();

import { createMock, DeepMocked } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';
import {
  ClaimType,
  CountryCode,
  Identity,
  KnownAssetType,
  SecurityIdentifierType,
  StatType,
  TransferRestrictionType,
} from '@polymeshassociation/polymesh-sdk/types';

import { MAX_CONTENT_HASH_LENGTH } from '~/assets/assets.consts';
import { AssetsController } from '~/assets/assets.controller';
import { AssetsService } from '~/assets/assets.service';
import { AssetDocumentDto } from '~/assets/dto/asset-document.dto';
import { SetStatsDto } from '~/assets/dto/transfer-restrictions/set-stats.dto';
import { SetTransferRestrictionsDto } from '~/assets/dto/transfer-restrictions/set-transfer-restrictions.dto';
import { AgentOperationModel } from '~/assets/models/agent-operation.model';
import { IssuedInFundingRoundModel } from '~/assets/models/issued-in-funding-round.model';
import { StatAccreditedClaimModel } from '~/assets/models/stat-claim-accredited.model';
import { StatAffiliateClaimModel } from '~/assets/models/stat-claim-affiliate.model';
import { StatJurisdictionClaimModel } from '~/assets/models/stat-claim-jurisdiction.model';
import { TransferRestrictionClaimCountModel } from '~/assets/models/transfer-restriction-claim-count.model';
import { TransferRestrictionClaimPercentageModel } from '~/assets/models/transfer-restriction-claim-percentage.model';
import { TransferRestrictionCountModel } from '~/assets/models/transfer-restriction-count.model';
import { TransferRestrictionPercentageModel } from '~/assets/models/transfer-restriction-percentage.model';
import { TransferRestrictionsModel } from '~/assets/models/transfer-restrictions.model';
import { VenueFilteringDetailsModel } from '~/assets/models/venue-filtering-details.model';
import { createAuthorizationRequestModel } from '~/authorizations/authorizations.util';
import { AssetHolderDto, AssetHolderType } from '~/common/dto/asset-holder.dto';
import { PaginatedResultsModel } from '~/common/models/paginated-results.model';
import { ProcessMode } from '~/common/types';
import { MetadataService } from '~/metadata/metadata.service';
import { PortfolioDto } from '~/portfolios/dto/portfolio.dto';
import { processedTxResult, testValues } from '~/test-utils/consts';
import { MockAsset, MockAuthorizationRequest, MockInstruction } from '~/test-utils/mocks';
import { MockAssetService, mockMetadataServiceProvider } from '~/test-utils/service-mocks';

const { signer, did, txResult, assetId } = testValues;

jest.mock('@polymeshassociation/polymesh-sdk/utils', () => ({
  ...jest.requireActual('@polymeshassociation/polymesh-sdk/utils'),
  isFungibleAsset: mockIsFungibleAsset,
}));

describe('AssetsController', () => {
  let controller: AssetsController;

  const mockAssetsService = new MockAssetService();
  let mockMetadataService: DeepMocked<MetadataService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AssetsController],
      providers: [AssetsService, mockMetadataServiceProvider],
    })
      .overrideProvider(AssetsService)
      .useValue(mockAssetsService)
      .compile();

    mockMetadataService = mockMetadataServiceProvider.useValue as DeepMocked<MetadataService>;

    controller = module.get<AssetsController>(AssetsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getGlobalMetadataKeys', () => {
    it('should return all global metadata keys', async () => {
      const mockGlobalMetadata = [
        {
          name: 'Global Metadata',
          id: new BigNumber(1),
          specs: { description: 'Some description' },
        },
      ];
      mockMetadataService.findGlobalKeys.mockResolvedValue(mockGlobalMetadata);

      const result = await controller.getGlobalMetadataKeys();

      expect(result).toEqual(mockGlobalMetadata);
    });
  });

  describe('getDetails', () => {
    it('should return the details', async () => {
      const mockFullAgents = [createMock<Identity>({ did })];

      const mockAssetDetails = {
        assetType: KnownAssetType.EquityCommon,
        isDivisible: false,
        name: 'NAME',
        owner: {
          did,
        },
        totalSupply: new BigNumber(1),
        ticker: 'TICKER',
      };
      const mockIdentifiers = [
        {
          type: SecurityIdentifierType.Isin,
          value: 'US000000000',
        },
      ];
      const mockAssetIsFrozen = false;
      const mockAsset = new MockAsset();
      mockAsset.details.mockResolvedValue({ ...mockAssetDetails, fullAgents: mockFullAgents });
      mockAsset.getIdentifiers.mockResolvedValue(mockIdentifiers);
      mockAsset.isFrozen.mockResolvedValue(mockAssetIsFrozen);

      const mockFundingRound = 'Series A';
      mockAsset.currentFundingRound.mockResolvedValue(mockFundingRound);

      mockAssetsService.findOne.mockResolvedValue(mockAsset);
      mockIsFungibleAsset.mockReturnValue(true);

      const result = await controller.getDetails({ asset: assetId });

      const mockResult = {
        ...mockAssetDetails,
        agents: [did],
        assetId: mockAsset.id,
        securityIdentifiers: mockIdentifiers,
        fundingRound: mockFundingRound,
        isFrozen: mockAssetIsFrozen,
      };

      expect(result).toEqual(mockResult);
    });
  });

  describe('getHolders', () => {
    const mockHolders = {
      data: [
        {
          identity: { did },
          balance: new BigNumber(1),
        },
      ],
      next: '0xddddd',
      count: new BigNumber(2),
    };

    it('should return the list of Asset holders', async () => {
      mockAssetsService.findHolders.mockResolvedValue(mockHolders);

      const result = await controller.getHolders({ asset: assetId }, { size: new BigNumber(1) });
      const expectedResults = mockHolders.data.map(holder => {
        return { identity: holder.identity.did, balance: holder.balance };
      });

      expect(result).toEqual(
        new PaginatedResultsModel({
          results: expectedResults,
          total: new BigNumber(mockHolders.count),
          next: mockHolders.next,
        })
      );
    });

    it('should return the list of Asset holders from a start value', async () => {
      mockAssetsService.findHolders.mockResolvedValue(mockHolders);

      const result = await controller.getHolders(
        { asset: assetId },
        { size: new BigNumber(1), start: 'SOME_START_KEY' }
      );

      const expectedResults = mockHolders.data.map(holder => {
        return { identity: holder.identity.did, balance: holder.balance };
      });

      expect(result).toEqual(
        new PaginatedResultsModel({
          results: expectedResults,
          total: new BigNumber(mockHolders.count),
          next: mockHolders.next,
        })
      );
    });
  });

  describe('getDocuments', () => {
    const mockDocuments = {
      data: [
        {
          name: 'TEST-DOC',
          uri: 'URI',
          contentHash: '0x'.padEnd(MAX_CONTENT_HASH_LENGTH, 'a'),
        },
      ],
      next: '0xddddd',
      count: new BigNumber(2),
    };

    it('should return the list of Asset documents', async () => {
      mockAssetsService.findDocuments.mockResolvedValue(mockDocuments);

      const result = await controller.getDocuments({ asset: assetId }, { size: new BigNumber(1) });

      expect(result).toEqual(
        new PaginatedResultsModel({
          results: mockDocuments.data,
          total: new BigNumber(mockDocuments.count),
          next: mockDocuments.next,
        })
      );
    });

    it('should return the list of Asset documents from a start value', async () => {
      mockAssetsService.findDocuments.mockResolvedValue(mockDocuments);

      const result = await controller.getDocuments(
        { asset: assetId },
        { size: new BigNumber(1), start: 'SOME_START_KEY' }
      );

      expect(result).toEqual(
        new PaginatedResultsModel({
          results: mockDocuments.data,
          total: new BigNumber(mockDocuments.count),
          next: mockDocuments.next,
        })
      );
    });
  });

  describe('setDocuments', () => {
    it('should call the service and return the results', async () => {
      const body = {
        signer: '0x6000',
        documents: [
          new AssetDocumentDto({
            name: 'TEST-DOC',
            uri: 'URI',
            contentHash: '0x'.padEnd(MAX_CONTENT_HASH_LENGTH, 'a'),
          }),
        ],
      };
      mockAssetsService.setDocuments.mockResolvedValue(txResult);

      const result = await controller.setDocuments({ asset: assetId }, body);
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.setDocuments).toHaveBeenCalledWith(assetId, body);
    });
  });

  describe('enableVenueFiltering', () => {
    it('should enable venue filtering for the asset', async () => {
      mockAssetsService.enableVenueFiltering.mockResolvedValue(txResult);
      const body = { signer };

      const result = await controller.enableVenueFiltering({ asset: assetId }, body);

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.enableVenueFiltering).toHaveBeenCalledWith(assetId, body);
    });
  });

  describe('disableVenueFiltering', () => {
    it('should disable venue filtering for the asset', async () => {
      mockAssetsService.disableVenueFiltering.mockResolvedValue(txResult);
      const body = { signer };

      const result = await controller.disableVenueFiltering({ asset: assetId }, body);

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.disableVenueFiltering).toHaveBeenCalledWith(assetId, body);
    });
  });

  describe('allowVenues', () => {
    it('should allow venues for the asset', async () => {
      mockAssetsService.allowVenues.mockResolvedValue(txResult);
      const body = { signer, venues: [new BigNumber(1)] };

      const result = await controller.allowVenues({ asset: assetId }, body);

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.allowVenues).toHaveBeenCalledWith(assetId, body);
    });
  });

  describe('disallowVenues', () => {
    it('should disallow venues for the asset', async () => {
      mockAssetsService.disallowVenues.mockResolvedValue(txResult);
      const body = { signer, venues: [new BigNumber(2)] };

      const result = await controller.disallowVenues({ asset: assetId }, body);

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.disallowVenues).toHaveBeenCalledWith(assetId, body);
    });
  });

  describe('getVenueFilteringDetails', () => {
    it('should return the venue filtering details', async () => {
      const details = {
        isEnabled: true,
        allowedVenues: [new BigNumber(1)],
        disallowedVenues: [],
      };
      mockAssetsService.getVenueFilteringDetails.mockResolvedValue(details);

      const result = await controller.getVenueFilteringDetails({ asset: assetId });

      expect(result).toEqual(new VenueFilteringDetailsModel(details));
      expect(mockAssetsService.getVenueFilteringDetails).toHaveBeenCalledWith(assetId);
    });
  });

  describe('createAsset', () => {
    it('should call the service and return the results', async () => {
      const input = {
        signer: '0x6000',
        name: 'Ticker Corp',
        ticker: 'TICKER',
        isDivisible: false,
        assetType: KnownAssetType.EquityCommon,
      };
      mockAssetsService.createAsset.mockResolvedValue(txResult);

      const result = await controller.createAsset(input);
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.createAsset).toHaveBeenCalledWith(input);
    });
  });

  describe('issue', () => {
    it('should call the service and return the results', async () => {
      const amount = new BigNumber(1000);
      mockAssetsService.issue.mockResolvedValue(txResult);

      const result = await controller.issue({ asset: assetId }, { signer, amount });
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.issue).toHaveBeenCalledWith(assetId, { signer, amount });
    });
  });

  describe('transferOwnership', () => {
    it('should call the service and return the results', async () => {
      const mockAuthorization = new MockAuthorizationRequest();
      const mockData = {
        ...txResult,
        result: mockAuthorization,
      };
      mockAssetsService.transferOwnership.mockResolvedValue(mockData);

      const body = { signer: '0x6000', target: '0x1000' };

      const result = await controller.transferOwnership({ asset: assetId }, body);

      expect(result).toEqual({
        ...processedTxResult,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        authorizationRequest: createAuthorizationRequestModel(mockAuthorization as any),
      });
      expect(mockAssetsService.transferOwnership).toHaveBeenCalledWith(assetId, body);
    });
  });

  describe('redeem', () => {
    it('should call the service and return the results', async () => {
      const amount = new BigNumber(1000);
      const from = new BigNumber(1);
      mockAssetsService.redeem.mockResolvedValue(txResult);

      const result = await controller.redeem({ asset: assetId }, { signer, amount, from });
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.redeem).toHaveBeenCalledWith(assetId, { signer, amount, from });
    });
  });

  describe('freeze', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.freeze.mockResolvedValue(txResult);

      const result = await controller.freeze({ asset: assetId }, { signer });
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.freeze).toHaveBeenCalledWith(assetId, { signer });
    });
  });

  describe('unfreeze', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.unfreeze.mockResolvedValue(txResult);

      const result = await controller.unfreeze({ asset: assetId }, { signer });
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.unfreeze).toHaveBeenCalledWith(assetId, { signer });
    });
  });

  describe('controllerTransfer', () => {
    it('should call the service and return the results', async () => {
      const amount = new BigNumber(1000);
      const origin = new PortfolioDto({ id: new BigNumber(1), did: '0x1000' });

      mockAssetsService.controllerTransfer.mockResolvedValue(txResult);

      const result = await controller.controllerTransfer(
        { asset: assetId },
        { signer, origin, amount }
      );

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.controllerTransfer).toHaveBeenCalledWith(assetId, {
        signer,
        origin,
        amount,
      });
    });
  });

  describe('transferFunds', () => {
    it('should call the service and return the results', async () => {
      const from = new AssetHolderDto({
        type: AssetHolderType.account,
        address: 'fromAddress',
      });
      const to = new AssetHolderDto({
        type: AssetHolderType.account,
        address: 'toAddress',
      });
      const amount = new BigNumber(100);
      const body = { signer, from, to, asset: assetId, amount };

      mockAssetsService.transferFunds.mockResolvedValue(txResult);

      const result = await controller.transferFunds(body);

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.transferFunds).toHaveBeenCalledWith(body);
    });

    it('should return the pending Instruction when the transfer does not settle immediately', async () => {
      const from = new AssetHolderDto({
        type: AssetHolderType.account,
        address: 'fromAddress',
      });
      const to = new AssetHolderDto({
        type: AssetHolderType.account,
        address: 'toAddress',
      });
      const amount = new BigNumber(100);
      const body = { signer, from, to, asset: assetId, amount };

      const mockInstruction = new MockInstruction();

      mockAssetsService.transferFunds.mockResolvedValue({
        ...txResult,
        result: mockInstruction,
      });

      const result = await controller.transferFunds(body);

      expect(result).toEqual({
        ...processedTxResult,
        instruction: mockInstruction,
      });
    });
  });

  describe('approveAllowance', () => {
    it('should call the service and return the results', async () => {
      const spender = 'spenderAddress';
      const amount = new BigNumber(500);
      const body = { signer, spender, amount };

      mockAssetsService.approveAllowance.mockResolvedValue(txResult);

      const result = await controller.approveAllowance({ asset: assetId }, body);

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.approveAllowance).toHaveBeenCalledWith(assetId, body);
    });
  });

  describe('getAllowance', () => {
    it('should return the allowance as a string', async () => {
      mockAssetsService.getAllowance.mockResolvedValue(new BigNumber(1000));

      const result = await controller.getAllowance(
        { asset: assetId },
        { owner: 'ownerAddress', spender: 'spenderAddress' }
      );

      expect(result).toBe('1000');
      expect(mockAssetsService.getAllowance).toHaveBeenCalledWith(assetId, {
        owner: 'ownerAddress',
        spender: 'spenderAddress',
      });
    });
  });

  describe('getOperationHistory', () => {
    it('should page the operations and return one row per operation', async () => {
      const mockAgent = {
        did: 'Ox6'.padEnd(66, '0'),
      };
      const mockEvent = {
        blockNumber: new BigNumber(123),
        blockHash: 'blockHash',
        blockDate: new Date('07/11/2022'),
        eventIndex: new BigNumber(1),
      };
      mockAssetsService.getOperationHistory.mockResolvedValue({
        data: [{ identity: mockAgent, event: mockEvent }],
        next: new BigNumber(1),
        count: new BigNumber(2),
      });

      const result = await controller.getOperationHistory(
        { asset: assetId },
        { size: new BigNumber(1), start: new BigNumber(0) }
      );

      expect(mockAssetsService.getOperationHistory).toHaveBeenCalledWith(
        assetId,
        new BigNumber(1),
        new BigNumber(0)
      );
      expect(result).toEqual(
        new PaginatedResultsModel({
          results: [new AgentOperationModel({ identity: mockAgent, event: mockEvent } as never)],
          total: new BigNumber(2),
          next: new BigNumber(1),
        })
      );
      expect(result.results[0]).toEqual({ did: mockAgent.did, event: mockEvent });
    });
  });

  describe('getRequiredMediators', () => {
    it('should call the service and return the results', async () => {
      const mockMediator = {
        did: 'Ox6'.padEnd(66, '0'),
      };

      mockAssetsService.getRequiredMediators.mockResolvedValue([mockMediator]);

      const result = await controller.getRequiredMediators({ asset: assetId });

      expect(result).toEqual({
        mediators: [mockMediator.did],
      });
    });
  });

  describe('getIssuedInFundingRound', () => {
    it('should call the service and return the amount issued in the funding round', async () => {
      mockAssetsService.getIssuedInFundingRound.mockResolvedValue(new BigNumber(1000));

      const result = await controller.getIssuedInFundingRound({
        asset: assetId,
        round: 'Series A',
      });

      expect(result).toEqual(
        new IssuedInFundingRoundModel({ fundingRound: 'Series A', issued: new BigNumber(1000) })
      );
    });
  });

  describe('addRequiredMediators', () => {
    it('should call the service and return the results', async () => {
      const mediators = ['someDid'];

      mockAssetsService.addRequiredMediators.mockResolvedValue(txResult);

      const result = await controller.addRequiredMediators(
        { asset: assetId },
        { signer, mediators }
      );

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.addRequiredMediators).toHaveBeenCalledWith(assetId, {
        signer,
        mediators,
      });
    });
  });

  describe('removeRequiredMediators', () => {
    it('should call the service and return the results', async () => {
      const mediators = ['someDid'];

      mockAssetsService.removeRequiredMediators.mockResolvedValue(txResult);

      const result = await controller.removeRequiredMediators(
        { asset: assetId },
        { signer, mediators }
      );

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.removeRequiredMediators).toHaveBeenCalledWith(assetId, {
        signer,
        mediators,
      });
    });
  });

  describe('preApprove', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.preApprove.mockResolvedValue(txResult);

      const result = await controller.preApprove({ asset: assetId }, { signer });

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.preApprove).toHaveBeenCalledWith(assetId, {
        signer,
      });
    });
  });

  describe('removePreApproval', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.removePreApproval.mockResolvedValue(txResult);

      const result = await controller.removePreApproval({ asset: assetId }, { signer });

      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.removePreApproval).toHaveBeenCalledWith(assetId, {
        signer,
      });
    });
  });

  describe('linkTicker', () => {
    it('should call the service and return the results', async () => {
      const ticker = 'TICKER';
      mockAssetsService.linkTickerToAsset.mockResolvedValue(txResult);

      const result = await controller.linkTicker({ asset: assetId }, { signer, ticker });
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.linkTickerToAsset).toHaveBeenCalledWith(assetId, { signer, ticker });
    });
  });

  describe('unlinkTicker', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.unlinkTickerFromAsset.mockResolvedValue(txResult);

      const result = await controller.unlinkTicker({ asset: assetId }, { signer });
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.unlinkTickerFromAsset).toHaveBeenCalledWith(assetId, { signer });
    });
  });

  describe('getTransferRestrictions', () => {
    it('should return active transfer restrictions with basic types', async () => {
      const mockTransferRestrictions = {
        paused: false,
        restrictions: [
          {
            type: TransferRestrictionType.Count,
            value: new BigNumber(1),
            exemptedIds: ['0x1000'],
          },
          {
            type: TransferRestrictionType.Percentage,
            value: new BigNumber(50),
          },
        ],
      };

      mockAssetsService.getTransferRestrictions.mockResolvedValue(mockTransferRestrictions);

      const result = await controller.getTransferRestrictions({ asset: assetId });

      expect(mockAssetsService.getTransferRestrictions).toHaveBeenCalledWith(assetId);
      expect(result).toBeInstanceOf(TransferRestrictionsModel);
      expect(result.paused).toBe(false);
      expect(result.restrictions).toHaveLength(mockTransferRestrictions.restrictions.length);

      const [countRestriction, percentageRestriction] = result.restrictions;

      expect(countRestriction).toBeInstanceOf(TransferRestrictionCountModel);
      const countRestrictionModel = countRestriction as TransferRestrictionCountModel;
      expect(countRestrictionModel.type).toBe(TransferRestrictionType.Count);
      expect(countRestrictionModel.value.toString()).toBe('1');
      expect(countRestrictionModel.exemptedIds).toEqual(
        mockTransferRestrictions.restrictions[0].exemptedIds
      );

      expect(percentageRestriction).toBeInstanceOf(TransferRestrictionPercentageModel);
      const percentageRestrictionModel =
        percentageRestriction as TransferRestrictionPercentageModel;
      expect(percentageRestrictionModel.type).toBe(TransferRestrictionType.Percentage);
      expect(percentageRestrictionModel.value.toString()).toBe('50');
    });

    it('should map claim-based restrictions into the response model', async () => {
      const affiliateIssuer = { did: '0x2000' } as unknown as Identity;
      const jurisdictionIssuer = { did: '0x3000' } as unknown as Identity;

      const mockTransferRestrictions = {
        paused: true,
        restrictions: [
          {
            type: TransferRestrictionType.ClaimCount,
            exemptedIds: ['0x4000'],
            value: {
              min: new BigNumber(5),
              max: new BigNumber(10),
              issuer: affiliateIssuer,
              claim: {
                type: ClaimType.Accredited,
                accredited: true,
              },
            },
          },
          {
            type: TransferRestrictionType.ClaimPercentage,
            value: {
              min: new BigNumber(15),
              max: new BigNumber(30),
              issuer: affiliateIssuer,
              claim: {
                type: ClaimType.Affiliate,
                affiliate: true,
              },
            },
          },
          {
            type: TransferRestrictionType.ClaimPercentage,
            value: {
              min: new BigNumber(20),
              max: new BigNumber(40),
              issuer: jurisdictionIssuer,
              claim: {
                type: ClaimType.Jurisdiction,
                countryCode: CountryCode.Us,
              },
            },
          },
        ],
      };

      mockAssetsService.getTransferRestrictions.mockResolvedValue(mockTransferRestrictions);

      const result = await controller.getTransferRestrictions({ asset: assetId });

      expect(mockAssetsService.getTransferRestrictions).toHaveBeenCalledWith(assetId);
      expect(result.paused).toBe(true);
      expect(result.restrictions).toHaveLength(mockTransferRestrictions.restrictions.length);

      const [claimCount, affiliatePercentage, jurisdictionPercentage] = result.restrictions;

      expect(claimCount).toBeInstanceOf(TransferRestrictionClaimCountModel);
      const claimCountModel = claimCount as TransferRestrictionClaimCountModel;
      expect(claimCountModel.type).toBe(TransferRestrictionType.ClaimCount);
      expect(claimCountModel.exemptedIds).toEqual(['0x4000']);
      expect(claimCountModel.value.min.toString()).toBe('5');
      expect(claimCountModel.value.max?.toString()).toBe('10');
      expect(claimCountModel.value.issuer).toEqual(affiliateIssuer);
      expect(claimCountModel.value.claim.type).toBe(ClaimType.Accredited);
      expect(claimCountModel.value.claim).toBeInstanceOf(StatAccreditedClaimModel);
      const accreditedClaim = claimCountModel.value.claim as StatAccreditedClaimModel;
      expect(accreditedClaim.accredited).toBe(true);

      expect(affiliatePercentage).toBeInstanceOf(TransferRestrictionClaimPercentageModel);
      const affiliatePercentageModel =
        affiliatePercentage as TransferRestrictionClaimPercentageModel;
      expect(affiliatePercentageModel.type).toBe(TransferRestrictionType.ClaimPercentage);
      expect(affiliatePercentageModel.value.min.toString()).toBe('15');
      expect(affiliatePercentageModel.value.max?.toString()).toBe('30');
      expect(affiliatePercentageModel.value.claim.type).toBe(ClaimType.Affiliate);
      expect(affiliatePercentageModel.value.claim).toBeInstanceOf(StatAffiliateClaimModel);
      const affiliateClaim = affiliatePercentageModel.value.claim as StatAffiliateClaimModel;
      expect(affiliateClaim.affiliate).toBe(true);

      expect(jurisdictionPercentage).toBeInstanceOf(TransferRestrictionClaimPercentageModel);
      const jurisdictionPercentageModel =
        jurisdictionPercentage as TransferRestrictionClaimPercentageModel;
      expect(jurisdictionPercentageModel.value.claim.type).toBe(ClaimType.Jurisdiction);
      expect(jurisdictionPercentageModel.value.claim).toBeInstanceOf(StatJurisdictionClaimModel);
      const jurisdictionClaim = jurisdictionPercentageModel.value
        .claim as StatJurisdictionClaimModel;
      expect(jurisdictionClaim.countryCode).toBe(CountryCode.Us);
    });
  });

  describe('setTransferRestrictions', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.setTransferRestrictions.mockResolvedValue(txResult);

      const dto = {
        signer,
        restrictions: [{ type: TransferRestrictionType.Count, count: new BigNumber(5) }],
      };

      const result = await controller.setTransferRestrictions(
        { asset: assetId },
        dto as SetTransferRestrictionsDto
      );
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.setTransferRestrictions).toHaveBeenCalledWith(assetId, dto);
    });
  });

  describe('getTransferRestrictionValues', () => {
    it('should return transfer restriction values', async () => {
      const mockTransferRestrictionValues = [
        {
          type: TransferRestrictionType.Count,
          value: new BigNumber(100),
        },
        {
          type: TransferRestrictionType.Percentage,
          value: new BigNumber(50),
        },
      ];

      mockAssetsService.getTransferRestrictionValues.mockResolvedValue(
        mockTransferRestrictionValues as never
      );

      const result = await controller.getTransferRestrictionValues({ asset: assetId });

      expect(mockAssetsService.getTransferRestrictionValues).toHaveBeenCalledWith(assetId);
      expect(result).toHaveLength(2);
      expect(result[0]).toBeDefined();
      expect(result[1]).toBeDefined();
    });
  });

  describe('addTransferRestrictions', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.addTransferRestrictions.mockResolvedValue(txResult);

      const dto = {
        signer,
        restrictions: [{ type: TransferRestrictionType.Percentage, percentage: new BigNumber(10) }],
      };

      const result = await controller.addTransferRestrictions(
        { asset: assetId },
        dto as SetTransferRestrictionsDto
      );
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.addTransferRestrictions).toHaveBeenCalledWith(assetId, dto);
    });
  });

  describe('removeTransferRestrictions', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.removeTransferRestrictions.mockResolvedValue(txResult);

      const result = await controller.removeTransferRestrictions(
        { asset: assetId },
        { signer, processMode: ProcessMode.Submit }
      );
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.removeTransferRestrictions).toHaveBeenCalledWith(assetId, {
        signer,
        processMode: ProcessMode.Submit,
      });
    });
  });

  describe('getStats', () => {
    it('should return the enabled statistics for the asset', async () => {
      const mockStats = [{ type: 'Count' }] as unknown as object[];

      mockAssetsService.getStats.mockResolvedValue(mockStats as unknown as never);

      const result = await controller.getStats({ asset: assetId });
      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('type', 'Count');
      expect(result[0]).not.toHaveProperty('value');
      expect(mockAssetsService.getStats).toHaveBeenCalledWith(assetId);
    });
  });

  describe('setStats', () => {
    it('should call the service and return the results', async () => {
      mockAssetsService.setStats.mockResolvedValue(txResult);

      const dto = {
        signer,
        stats: [
          {
            type: StatType.Count,
            count: new BigNumber(100),
          },
        ],
      } as unknown as SetStatsDto;

      const result = await controller.setStats({ asset: assetId }, dto);
      expect(result).toEqual(processedTxResult);
      expect(mockAssetsService.setStats).toHaveBeenCalledWith(assetId, dto);
    });
  });
});
