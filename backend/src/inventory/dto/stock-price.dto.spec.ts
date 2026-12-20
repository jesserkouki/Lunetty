import { validate } from 'class-validator';
import { CreateStockDto } from './create-stock.dto';
import { UpdateStockDto } from './update-stock.dto';

describe('stock price DTOs', () => {
  it.each([
    [CreateStockDto, '123.456'],
    [UpdateStockDto, '123.456'],
  ])('accepts a decimal string for %p', async (Dto, price) => {
    const dto = Object.assign(new Dto(), { prix_vente: price });
    const errors = await validate(dto, { skipMissingProperties: true });

    expect(errors).toHaveLength(0);
  });

  it.each([
    [CreateStockDto, 123.456],
    [UpdateStockDto, 123.456],
    [CreateStockDto, '0.000'],
    [UpdateStockDto, '123.4567'],
  ])('rejects invalid price %p for %p', async (Dto, price) => {
    const dto = Object.assign(new Dto(), { prix_vente: price });
    const errors = await validate(dto, { skipMissingProperties: true });

    expect(errors.some((error) => error.property === 'prix_vente')).toBe(true);
  });
});
