export type UnitType = "weight" | "liquid" | "discrete";

export interface Ingredient {
  id: string;
  name: string;
  stock: number; // internally stored in lowest unit (Grams, Milliliters, or Pieces)
  unitType: UnitType;
  unitLabel: string; // e.g. "حبة", "علبة", "كيس", "باكو", "زجاجة", "جرام", "مل"
  minStockAlert: number; // threshold in lowest unit
}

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
