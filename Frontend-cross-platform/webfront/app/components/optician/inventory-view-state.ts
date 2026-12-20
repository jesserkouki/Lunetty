import type { InventoryFilters } from "../../../services/inventory.service";

export type InventoryStatusTab = "all" | "low" | "out";

export interface InventoryViewState {
  q: string;
  brand: string;
  color: string;
  audience: string;
  location: string;
  type: string;
  sort: NonNullable<InventoryFilters["tri"]>;
  order: "asc" | "desc";
  tab: InventoryStatusTab;
}

const inventoryQueryKeys = [
  "stock_q",
  "stock_brand",
  "stock_color",
  "stock_audience",
  "stock_location",
  "stock_type",
  "stock_sort",
  "stock_order",
  "stock_tab",
] as const;

const sortValues: NonNullable<InventoryFilters["tri"]>[] = [
  "pertinence",
  "marque",
  "modele",
  "stock",
  "prix",
  "date",
];

export function readInventoryViewState(
  search: string,
  defaultTab: InventoryStatusTab = "all",
): InventoryViewState {
  const params = new URLSearchParams(search);
  const sort = params.get("stock_sort");
  const order = params.get("stock_order");
  const tab = params.get("stock_tab");
  return {
    q: params.get("stock_q") ?? "",
    brand: params.get("stock_brand") ?? "",
    color: params.get("stock_color") ?? "",
    audience: params.get("stock_audience") ?? "",
    location: params.get("stock_location") ?? "",
    type: params.get("stock_type") ?? "",
    sort:
      sort && sortValues.includes(sort as InventoryViewState["sort"])
        ? (sort as InventoryViewState["sort"])
        : "date",
    order: order === "asc" ? "asc" : "desc",
    tab: tab === "low" || tab === "out" ? tab : defaultTab,
  };
}

export function writeInventoryViewState(
  search: string,
  state: InventoryViewState,
): string {
  const params = new URLSearchParams(search);
  for (const key of inventoryQueryKeys) params.delete(key);
  const values: Record<(typeof inventoryQueryKeys)[number], string> = {
    stock_q: state.q.trim(),
    stock_brand: state.brand.trim(),
    stock_color: state.color.trim(),
    stock_audience: state.audience,
    stock_location: state.location,
    stock_type: state.type,
    stock_sort: state.sort,
    stock_order: state.order,
    stock_tab: state.tab,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value && !(key === "stock_tab" && value === "all")) {
      params.set(key, value);
    }
  }
  return params.toString();
}

export function formatInventoryPower(value: unknown): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const formatted = Math.abs(number).toFixed(2).replace(".", ",");
  return `${number < 0 ? "−" : "+"}${formatted}`;
}

export function optimisticReceiveQuantity(
  currentQuantity: number,
  receivedQuantity: number,
): number {
  return currentQuantity + receivedQuantity;
}
