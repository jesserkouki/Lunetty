import type { Frame, OpticianStore } from "../app/lib/marketplace-types";

function normalizeText(value: string) {
  return value
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function findSiteSearchResults(
  frames: Frame[],
  stores: OpticianStore[],
  query: string,
  limit?: number,
) {
  const search = normalizeText(query.trim());
  if (!search) return { frames: [], stores: [] };

  const matchingFrames = frames.filter((frame) =>
    normalizeText(
      `${frame.name} ${frame.brand} ${frame.category} ${frame.storeName} ${frame.city}`,
    ).includes(search),
  );
  const matchingStores = stores.filter((store) =>
    normalizeText(
      `${store.name} ${store.address} ${store.district} ${store.city}`,
    ).includes(search),
  );

  return {
    frames: limit === undefined ? matchingFrames : matchingFrames.slice(0, limit),
    stores: limit === undefined ? matchingStores : matchingStores.slice(0, limit),
  };
}
