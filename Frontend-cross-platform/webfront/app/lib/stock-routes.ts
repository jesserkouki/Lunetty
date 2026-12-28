export const SELLER_WORKSPACE_PATHS = ["/optician"] as const;

export const STOCK_MANAGEMENT_PATHS = [
  "/optician/inventory",
  "/optician/locations",
  "/employee/inventory",
  "/employee/locations",
] as const;

function matchesRouteOrDescendant(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`);
}

export function isSellerWorkspaceRoute(pathname: string) {
  return SELLER_WORKSPACE_PATHS.some((path) =>
    matchesRouteOrDescendant(pathname, path),
  );
}

export function isStockManagementRoute(pathname: string) {
  return STOCK_MANAGEMENT_PATHS.some(
    (path) => matchesRouteOrDescendant(pathname, path),
  );
}
