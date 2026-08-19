export type UnitType = "weight" | "liquid" | "discrete";

export interface Ingredient {
  id: string;
  name: string;
  stock: number; // internally stored in lowest unit (Grams, Milliliters, or Pieces)
  unitType: UnitType;
  unitLabel: string; // e.g. "حبة", "علبة", "كيس", "باكو", "زجاجة", "جرام", "مل"
  minStockAlert: number; // threshold in lowest unit
}

export const INITIAL_INVENTORY: Ingredient[] = [
  { id: "coffee_beans", name: "حبوب البن", stock: 5000, unitType: "weight", unitLabel: "جرام", minStockAlert: 500 },
  { id: "milk", name: "حليب كامل الدسم", stock: 10000, unitType: "liquid", unitLabel: "مل", minStockAlert: 1500 },
  { id: "sugar", name: "سكر ناعم", stock: 3000, unitType: "weight", unitLabel: "جرام", minStockAlert: 300 },
  { id: "water", name: "مياه مفلترة", stock: 20000, unitType: "liquid", unitLabel: "مل", minStockAlert: 2000 },
  { id: "caramel_syrup", name: "سيروب كراميل", stock: 1000, unitType: "liquid", unitLabel: "مل", minStockAlert: 200 },
  { id: "tea_leaves", name: "أوراق الشاي", stock: 1000, unitType: "weight", unitLabel: "جرام", minStockAlert: 100 },
  { id: "chocolate_powder", name: "بودرة شوكولاتة", stock: 1500, unitType: "weight", unitLabel: "جرام", minStockAlert: 200 },
  { id: "orange_fruit", name: "برتقال طازج", stock: 50, unitType: "discrete", unitLabel: "حبة", minStockAlert: 10 },
  { id: "frozen_croissant", name: "كرواسون مجمد", stock: 30, unitType: "discrete", unitLabel: "حبة", minStockAlert: 5 },
  { id: "cheese", name: "جبنة موزاريلا وشيدر", stock: 2500, unitType: "weight", unitLabel: "جرام", minStockAlert: 500 },
  { id: "potato", name: "بطاطس نصف مقلية", stock: 8000, unitType: "weight", unitLabel: "جرام", minStockAlert: 1500 },
  { id: "waffle_mix", name: "خليط وافل وبانكيك", stock: 4000, unitType: "weight", unitLabel: "جرام", minStockAlert: 600 },
  { id: "nutella", name: "شوكولاتة نوتيلا", stock: 2000, unitType: "weight", unitLabel: "جرام", minStockAlert: 300 },
  { id: "honey", name: "عسل طبيعي", stock: 1000, unitType: "weight", unitLabel: "جرام", minStockAlert: 200 },
  { id: "honey_cake_slice", name: "كيك عسل شرائح", stock: 12, unitType: "discrete", unitLabel: "قطعة", minStockAlert: 3 },
  { id: "cheesecake_slice", name: "تشيز كيك شرائح", stock: 12, unitType: "discrete", unitLabel: "قطعة", minStockAlert: 3 },
  { id: "sliced_bread", name: "خبز توست", stock: 60, unitType: "discrete", unitLabel: "حبة", minStockAlert: 15 },
  { id: "chicken_breast", name: "صدور دجاج للكلوب", stock: 5000, unitType: "weight", unitLabel: "جرام", minStockAlert: 1000 },
  { id: "halloumi", name: "جبن حلومي", stock: 3000, unitType: "weight", unitLabel: "جرام", minStockAlert: 500 },
  { id: "tuna", name: "تونة معلبة", stock: 2000, unitType: "weight", unitLabel: "جرام", minStockAlert: 400 }
];

/**
 * Format the internal base unit (grams, milliliters) into human-readable kilograms or liters if large.
 */
export const formatStock = (stock: number, unitType: UnitType, unitLabel: string): string => {
  if (unitType === "discrete") {
    return `${stock} ${unitLabel}`;
  }
  
  if (unitType === "weight") {
    if (stock >= 1000) {
      const kg = stock / 1000;
      return `${kg % 1 === 0 ? kg.toFixed(0) : kg.toFixed(2)} كجم`;
    }
    return `${stock} جرام`;
  }
  
  if (unitType === "liquid") {
    if (stock >= 1000) {
      const L = stock / 1000;
      return `${L % 1 === 0 ? L.toFixed(0) : L.toFixed(2)} لتر`;
    }
    return `${stock} مل`;
  }

  return `${stock}`;
};
