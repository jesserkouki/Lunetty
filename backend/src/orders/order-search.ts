import { Prisma } from '@prisma/client';

export interface PreparedOrderSearch {
  query: string;
  words: string[];
  phoneDigits: string;
  amount: string | null;
}

const textFields = [
  Prisma.sql`o."order_number"`,
  Prisma.sql`u."prenom"`,
  Prisma.sql`u."nom_famille"`,
  Prisma.sql`u."email"`,
  Prisma.sql`cm."prenom"`,
  Prisma.sql`cm."nom"`,
  Prisma.sql`cm."email"`,
  Prisma.sql`item."instantane_nom_produit"`,
  Prisma.sql`item."sku_snapshot"`,
];

const nameFields = [
  Prisma.sql`u."prenom"`,
  Prisma.sql`u."nom_famille"`,
  Prisma.sql`cm."prenom"`,
  Prisma.sql`cm."nom"`,
];

export function prepareOrderSearch(value: string | undefined): PreparedOrderSearch {
  const query = (value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^#/, '')
    .trim()
    .toLowerCase();
  const words = query ? query.split(' ') : [];
  const phoneDigits = /^[+\d().\s-]+$/.test(query)
    ? query.replace(/\D/g, '').replace(/^00216/, '').replace(/^216(?=\d{8,}$)/, '')
    : '';
  const amount =
    words.length === 1 && /^\d+(?:[,.]\d{1,3})?$/.test(words[0])
      ? words[0].replace(',', '.')
      : null;

  return { query, words, phoneDigits, amount };
}

export function escapeOrderLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function fieldContains(field: Prisma.Sql, value: string): Prisma.Sql {
  return Prisma.sql`public.normalize_order_search(${field}) LIKE public.normalize_order_search(${
    `%${escapeOrderLike(value)}%`
  }) ESCAPE E'\\\\'`;
}

export function buildOrderWordMatch(
  words: string[],
  phoneDigits: string,
  amount: string | null,
): Prisma.Sql {
  return Prisma.join(
    words.map((word) => {
      const matches: Prisma.Sql[] = textFields.map((field) =>
        fieldContains(field, word),
      );
      if (phoneDigits.length >= 3) {
        matches.push(
          Prisma.sql`public.normalize_order_phone(u."phone") LIKE ${`%${phoneDigits}%`}`,
          Prisma.sql`public.normalize_order_phone(cm."telephone") LIKE ${`%${phoneDigits}%`}`,
        );
      }
      if (amount && word === words[0]) {
        matches.push(Prisma.sql`o."grand_total" = ${amount}::numeric`);
      }
      return Prisma.sql`(${Prisma.join(matches, ' OR ')})`;
    }),
    ' AND ',
  );
}

export function buildOrderNameMatch(words: string[]): Prisma.Sql {
  return Prisma.join(
    words.map((word) => {
      const matches = nameFields.map((field) => fieldContains(field, word));
      return Prisma.sql`(${Prisma.join(matches, ' OR ')})`;
    }),
    ' AND ',
  );
}
