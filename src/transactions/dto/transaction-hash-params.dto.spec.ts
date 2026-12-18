import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { TransactionHashParamsDto } from '~/transactions/dto/transaction-hash-params.dto';

const digits = 'e105f6726497e41165a04701f4d29fcd0353e88839180dde251e93dd33772ade';

const isValid = async (hash: string): Promise<boolean> => {
  const errors = await validate(plainToInstance(TransactionHashParamsDto, { hash }));

  return errors.length === 0;
};

describe('TransactionHashParamsDto', () => {
  it.each([
    ['a lowercase hash', `0x${digits}`],
    ['an uppercase hash', `0x${digits.toUpperCase()}`],
    ['an uppercase prefix', `0X${digits}`],
  ])('should accept %s', async (_, hash) => {
    await expect(isValid(hash)).resolves.toBe(true);
  });

  it.each([
    ['66 hex digits with no prefix', `ab${digits}`],
    ['64 hex digits with no prefix', digits],
    ['a 0h prefix', `0h${digits}`],
    ['a hash one digit short', `0x${digits.slice(1)}`],
    ['a hash one digit long', `0x${digits}a`],
    ['a non hexadecimal digit', `0x${digits.slice(1)}g`],
  ])('should refuse %s', async (_, hash) => {
    await expect(isValid(hash)).resolves.toBe(false);
  });
});
