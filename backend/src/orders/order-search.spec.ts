import {
  buildOrderWordMatch,
  escapeOrderLike,
  prepareOrderSearch,
} from './order-search';

describe('order search preparation', () => {
  it('trims, collapses spaces and removes one leading order-number marker', () => {
    expect(prepareOrderSearch('  #LUN-BA4915   AMINE  ')).toMatchObject({
      query: 'lun-ba4915 amine',
      words: ['lun-ba4915', 'amine'],
    });
  });

  it('normalizes international phone prefixes to local digits', () => {
    expect(prepareOrderSearch('+216 22 123 456').phoneDigits).toBe('22123456');
    expect(prepareOrderSearch('00216-22-123-456').phoneDigits).toBe('22123456');
    expect(prepareOrderSearch('22 123 456').phoneDigits).toBe('22123456');
  });

  it('escapes LIKE metacharacters without changing SQL quote handling', () => {
    expect(escapeOrderLike(String.raw`%_'\\`)).toBe(String.raw`\%\_'\\\\`);
    const sql = buildOrderWordMatch([String.raw`%'"`], '', null);
    expect(sql.sql).toContain("ESCAPE E'\\\\'");
    expect(sql.values).toContain(String.raw`%\%'"%`);
  });

  it('builds ANDed word clauses over normalized order and customer fields', () => {
    const sql = buildOrderWordMatch(['taïb', 'amine'], '22123456', null);

    expect(sql.sql).toContain(' AND ');
    expect(sql.sql).toContain('public.normalize_order_search');
    expect(sql.sql).toContain('o."order_number"');
    expect(sql.sql).toContain('u."email"');
    expect(sql.sql).toContain('cm."telephone"');
    expect(sql.sql).toContain('item."sku_snapshot"');
    expect(sql.values).toContain('%taïb%');
    expect(sql.values).toContain('%amine%');
  });
});
