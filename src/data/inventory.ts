export type UnitType = "weight" | "liquid" | "discrete";

export interface Ingredient {
  id: string;
  name: string;
  stock: number; // internally stored in lowest unit (Grams, Milliliters, or Pieces)
  unitType: UnitType;
  unitLabel: string; // e.g. "حبة", "علبة", "كيس", "باكو", "زجاجة", "جرام", "مل"
  minStockAlert: number; // threshold in lowest unit
  costPerUnit?: number; // cost of ONE lowest unit (per gram / ml / piece)
  packageSize?: number; // purchase package in lowest unit (e.g. 750 ml bottle), 0 = none
  packageLabel?: string; // e.g. "زجاجة", "علبة", "كرتونة"
}

/** Stock expressed in packages, e.g. "≈ 6.5 زجاجة" ("" when no package is set). */
export const formatPackages = (ing: Ingredient): string => {
  if (!ing.packageSize || ing.packageSize <= 0) return "";
  const n = ing.stock / ing.packageSize;
  return `≈ ${+n.toFixed(1)} ${ing.packageLabel || "عبوة"}`;
};

/**
 * Costs are entered per kilogram / liter / piece (as on purchase invoices) but
 * stored per lowest unit. Returns the factor between the two and its label.
 */
export const costUnit = (unitType: UnitType, unitLabel: string): { factor: number; label: string } => {
  if (unitType === "weight") return { factor: 1000, label: "كجم" };
  if (unitType === "liquid") return { factor: 1000, label: "لتر" };
  return { factor: 1, label: unitLabel };
};

/**
 * Format the internal base unit (grams, milliliters) into human-readable kilograms or liters if large.
 */
export const formatStock = (stock: number, unitType: UnitType, unitLabel: string): string => {
  if (unitType === "discrete") {
    return `${stock} ${unitLabel}`;
  }
  
  if (unitType === "weight") {
    if (Math.abs(stock) >= 1000) {
      const kg = stock / 1000;
      return `${kg % 1 === 0 ? kg.toFixed(0) : kg.toFixed(2)} كجم`;
    }
    return `${stock} جرام`;
  }
  
  if (unitType === "liquid") {
    if (Math.abs(stock) >= 1000) {
      const L = stock / 1000;
      return `${L % 1 === 0 ? L.toFixed(0) : L.toFixed(2)} لتر`;
    }
    return `${stock} مل`;
  }

  return `${stock}`;
};
