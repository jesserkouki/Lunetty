import { randomUUID } from 'node:crypto';

export function createStoreSlug(name: string) {
  const base =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 150) || 'boutique';
  return `${base}-${randomUUID().replace(/-/g, '').slice(0, 8)}`;
}
