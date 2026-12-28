import { describe, expect, it } from "vitest";
import {
  isSellerWorkspaceRoute,
  isStockManagementRoute,
} from "./stock-routes";

describe("isSellerWorkspaceRoute", () => {
  it.each([
    "/optician",
    "/optician/dashboard",
    "/optician/inventory",
    "/optician/locations/primary",
    "/optician/chats",
  ])("matches seller workspace route %s", (pathname) => {
    expect(isSellerWorkspaceRoute(pathname)).toBe(true);
  });

  it.each([
    "/",
    "/optician-shop/example",
    "/opticiens/shop-123",
    "/client/dashboard",
    "/employee/dashboard",
  ])("does not match non-seller route %s", (pathname) => {
    expect(isSellerWorkspaceRoute(pathname)).toBe(false);
  });
});

describe("isStockManagementRoute", () => {
  it.each([
    "/optician/inventory",
    "/optician/inventory/item-123",
    "/optician/locations",
    "/employee/inventory",
    "/employee/locations/primary",
  ])("matches stock route %s", (pathname) => {
    expect(isStockManagementRoute(pathname)).toBe(true);
  });

  it.each([
    "/optician/dashboard",
    "/optician/purchasing",
    "/employee/chats",
    "/client/inventory",
    "/optician/inventory-other",
  ])("does not match non-stock route %s", (pathname) => {
    expect(isStockManagementRoute(pathname)).toBe(false);
  });
});
