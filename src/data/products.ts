export interface RecipeItem {
  ingredientId: string;
  quantity: number; // internally stored in Grams (جرام) or Milliliters (مل)
}

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  icon: string;
  color: string;
  recipe: RecipeItem[];
  /** Where the item is prepared: bar or kitchen. Defaults to "kitchen". */
  destination?: "bar" | "kitchen";
  /** Lowest allowed unit price after discount (0/undefined = no limit). */
  minPrice?: number;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  /** Where this category's products are prepared. The virtual "all" has none. */
  destination?: "bar" | "kitchen";
}
