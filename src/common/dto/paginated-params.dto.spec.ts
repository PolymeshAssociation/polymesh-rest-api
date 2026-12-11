import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';

import { PaginatedParamsDto } from '~/common/dto/paginated-params.dto';

// the same options the app's global pipe uses in main.ts
const pipe = new ValidationPipe({
  transform: true,
  transformOptions: { enableImplicitConversion: true },
  whitelist: true,
});

const metadata: ArgumentMetadata = { type: 'query', metatype: PaginatedParamsDto };

const parse = (query: Record<string, string>): Promise<PaginatedParamsDto> =>
  pipe.transform(query, metadata);

describe('PaginatedParamsDto', () => {
  it('should default the size to 10', async () => {
    const dto = await parse({});

    expect(dto.size).toEqual(new BigNumber(10));
  });

  it.each([
    ['without a start', {}],
    ['with a start', { start: '10' }],
  ])('should refuse a size over 30 %s', (_, query) => {
    return expect(parse({ ...query, size: '31' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should accept a size of 30 without a start', async () => {
    const dto = await parse({ size: '30' });

    expect(dto.size).toEqual(new BigNumber(30));
  });
});
