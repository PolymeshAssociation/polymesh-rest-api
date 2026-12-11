import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';

import { GetTransactionsDto } from '~/portfolios/dto/get-transactions.dto';

// the same options the app's global pipe uses in main.ts
const pipe = new ValidationPipe({
  transform: true,
  transformOptions: { enableImplicitConversion: true },
  whitelist: true,
});

const metadata: ArgumentMetadata = { type: 'query', metatype: GetTransactionsDto };

const parse = (query: Record<string, string>): Promise<GetTransactionsDto> =>
  pipe.transform(query, metadata);

describe('GetTransactionsDto', () => {
  it.each([
    ['true', true],
    ['false', false],
  ])('should read the query string %s as %s', async (raw, expected) => {
    const dto = await parse({ nonFungible: raw, isInternalTransfer: raw, hasInstruction: raw });

    expect(dto.nonFungible).toBe(expected);
    expect(dto.isInternalTransfer).toBe(expected);
    expect(dto.hasInstruction).toBe(expected);
  });

  it('should leave a boolean filter that is not given out', async () => {
    const dto = await parse({});

    expect(dto.nonFungible).toBeUndefined();
  });

  it('should refuse a boolean filter that is neither true nor false', () => {
    return expect(parse({ nonFungible: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should refuse an asset that is neither a ticker nor an Asset ID', () => {
    return expect(parse({ asset: 'not an asset!' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should refuse the `account` filter it replaced, naming `signer`', async () => {
    const error = await parse({ account: '5grwXxx' }).catch(err => err);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(JSON.stringify(error.getResponse())).toContain('use `signer`');
  });
});
