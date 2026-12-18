import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { BigNumber } from '@polymeshassociation/polymesh-sdk';

import { MiddlewarePaginatedParamsDto } from '~/common/dto/middleware-paginated-params.dto';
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

  it.each(['0', '-5', '1.5', 'abc'])('should refuse a size of %s', size => {
    return expect(parse({ size })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('should leave the start as it was sent, as it can be a key for the chain', async () => {
    const dto = await parse({ start: '0x450a3' });

    expect(dto.start).toBe('0x450a3');
  });
});

describe('MiddlewarePaginatedParamsDto', () => {
  const parseMiddleware = (query: Record<string, string>): Promise<MiddlewarePaginatedParamsDto> =>
    pipe.transform(query, { type: 'query', metatype: MiddlewarePaginatedParamsDto });

  it('should read the start as a number', async () => {
    const dto = await parseMiddleware({ start: '20' });

    expect(dto.start).toEqual(new BigNumber(20));
  });

  it('should leave the start out when it is not sent', async () => {
    const dto = await parseMiddleware({});

    expect(dto.start).toBeUndefined();
  });

  it.each(['abc', '-1', '1.5'])('should refuse a start of %s', start => {
    return expect(parseMiddleware({ start })).rejects.toBeInstanceOf(BadRequestException);
  });
});
