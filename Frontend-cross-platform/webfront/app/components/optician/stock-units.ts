export type StockArticleType =
  | "MONTURE"
  | "VERRE_VUE"
  | "VERRE_SOLEIL"
  | "LENTILLE";

export type StockUnit = "PIECE" | "PAIRE" | "BOITE";

export function stockUnitForType(type: StockArticleType): StockUnit {
  if (type === "VERRE_VUE") return "PAIRE";
  if (type === "LENTILLE") return "BOITE";
  return "PIECE";
}

export function stockUnitLabel(unit: StockUnit | string, plural = false) {
  if (unit === "PAIRE" || unit === "paire") return plural ? "paires" : "paire";
  if (unit === "BOITE" || unit === "boite") return plural ? "boîtes" : "boîte";
  return plural ? "pièces" : "pièce";
}

export function stockUnitLabelForType(type: StockArticleType, plural = false) {
  return stockUnitLabel(stockUnitForType(type), plural);
}
