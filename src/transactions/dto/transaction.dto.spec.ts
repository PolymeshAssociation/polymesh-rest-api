import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { TransactionDto } from '~/transactions/dto/transaction.dto';

const hex = (bytes: number): string => 'ab'.repeat(bytes);

const validPayload = {
  specVersion: '0x01',
  transactionVersion: '0x01',
  address: '5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY',
  blockHash: `0x${hex(32)}`,
  blockNumber: '0x01',
  era: '0x00',
  genesisHash: `0x${hex(32)}`,
  method: '0x01',
  nonce: '0x00',
  signedExtensions: [],
  tip: '0x00',
  version: 4,
};

const signatureErrors = async (signature: string): Promise<string[]> => {
  const dto = plainToInstance(TransactionDto, {
    signature,
    method: '0x01',
    payload: validPayload,
    rawPayload: { address: validPayload.address, data: '0x01', type: 'payload' },
    metadata: {},
  });

  const errors = await validate(dto);

  return errors.filter(({ property }) => property === 'signature').map(({ property }) => property);
};

describe('TransactionDto', () => {
  describe('signature', () => {
    it.each([
      ['ed25519', `0x00${hex(64)}`],
      ['sr25519', `0x01${hex(64)}`],
      ['ecdsa', `0x02${hex(65)}`],
      ['without the 0x prefix', `01${hex(64)}`],
      ['uppercase', `0x01${hex(64).toUpperCase()}`],
    ])('should accept a well formed %s signature', async (_, signature) => {
      expect(await signatureErrors(signature)).toEqual([]);
    });

    it.each([
      ['an empty key type only', '0x01'],
      ['a signature that is too short', `0x01${hex(10)}`],
      ['a signature that is too long', `0x01${hex(65)}`],
      ['an ecdsa signature with the sr25519 key type', `0x01${hex(65)}`],
      ['an ed25519 signature with the ecdsa key type', `0x02${hex(64)}`],
      ['an unknown key type', `0x03${hex(64)}`],
      ['no key type byte', `0x${hex(64)}`],
      ['non hex characters', `0x01${'zz'.repeat(64)}`],
    ])('should reject %s', async (_, signature) => {
      expect(await signatureErrors(signature)).toEqual(['signature']);
    });
  });
});
