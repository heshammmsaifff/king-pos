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

export const CATEGORIES: Category[] = [
  { id: "all", name: "كل الأصناف", icon: "" },
  { id: "hot_drinks", name: "مشروبات ساخنة", icon: "" },
  { id: "cold_drinks", name: "مشروبات باردة", icon: "" },
  { id: "meals", name: "وجبات خفيفة", icon: "" },
  { id: "sweets", name: "الحلويات", icon: "" },
  { id: "sandwiches", name: "سندوتشات", icon: "" }
];

export const PRODUCTS: Product[] = [
  // Hot Drinks
  { 
    id: "1", 
    name: "قهوة إسبريسو", 
    price: 12.0, 
    category: "hot_drinks", 
    icon: "", 
    color: "#6f4e37",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 18 },
      { ingredientId: "water", quantity: 50 }
    ]
  },
  { 
    id: "2", 
    name: "لاتيه كافيه", 
    price: 18.0, 
    category: "hot_drinks", 
    icon: "", 
    color: "#c5a880",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 18 },
      { ingredientId: "milk", quantity: 150 },
      { ingredientId: "water", quantity: 30 }
    ]
  },
  { 
    id: "3", 
    name: "كابتشينو", 
    price: 17.0, 
    category: "hot_drinks", 
    icon: "", 
    color: "#b08968",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 18 },
      { ingredientId: "milk", quantity: 120 },
      { ingredientId: "water", quantity: 30 }
    ]
  },
  { 
    id: "4", 
    name: "أمريكانو", 
    price: 14.0, 
    category: "hot_drinks", 
    icon: "", 
    color: "#3d2314",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 18 },
      { ingredientId: "water", quantity: 200 }
    ]
  },
  { 
    id: "5", 
    name: "شاي عدني", 
    price: 8.0, 
    category: "hot_drinks", 
    icon: "", 
    color: "#d08a54",
    recipe: [
      { ingredientId: "tea_leaves", quantity: 5 },
      { ingredientId: "milk", quantity: 50 },
      { ingredientId: "water", quantity: 150 },
      { ingredientId: "sugar", quantity: 15 }
    ]
  },
  { 
    id: "6", 
    name: "ميكاتو كراميل", 
    price: 20.0, 
    category: "hot_drinks", 
    icon: "", 
    color: "#e89f65",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 18 },
      { ingredientId: "milk", quantity: 100 },
      { ingredientId: "water", quantity: 30 },
      { ingredientId: "caramel_syrup", quantity: 15 }
    ]
  },
  { 
    id: "7", 
    name: "قهوة عربية (دلة)", 
    price: 35.0, 
    category: "hot_drinks", 
    icon: "", 
    color: "#d4af37",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 40 },
      { ingredientId: "water", quantity: 600 }
    ]
  },

  // Cold Drinks
  { 
    id: "8", 
    name: "سبانش لاتيه بارد", 
    price: 22.0, 
    category: "cold_drinks", 
    icon: "", 
    color: "#8ecae6",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 18 },
      { ingredientId: "milk", quantity: 180 },
      { ingredientId: "water", quantity: 30 }
    ]
  },
  { 
    id: "9", 
    name: "ميلك شيك أوريو", 
    price: 24.0, 
    category: "cold_drinks", 
    icon: "", 
    color: "#4a4e69",
    recipe: [
      { ingredientId: "milk", quantity: 200 },
      { ingredientId: "chocolate_powder", quantity: 20 }
    ]
  },
  { 
    id: "10", 
    name: "عصير برتقال طازج", 
    price: 15.0, 
    category: "cold_drinks", 
    icon: "", 
    color: "#fb8500",
    recipe: [
      { ingredientId: "orange_fruit", quantity: 3 }
    ]
  },
  { 
    id: "11", 
    name: "موهيتو فراولة", 
    price: 19.0, 
    category: "cold_drinks", 
    icon: "", 
    color: "#ffb703",
    recipe: [
      { ingredientId: "water", quantity: 150 },
      { ingredientId: "sugar", quantity: 15 }
    ]
  },
  { 
    id: "12", 
    name: "آيس أمريكانو", 
    price: 15.0, 
    category: "cold_drinks", 
    icon: "", 
    color: "#219ebc",
    recipe: [
      { ingredientId: "coffee_beans", quantity: 18 },
      { ingredientId: "water", quantity: 180 }
    ]
  },

  // Meals
  { 
    id: "13", 
    name: "بطاطس مقلية بالجبنة", 
    price: 15.0, 
    category: "meals", 
    icon: "", 
    color: "#ffb703",
    recipe: [
      { ingredientId: "potato", quantity: 150 },
      { ingredientId: "cheese", quantity: 40 }
    ]
  },
  { 
    id: "14", 
    name: "كرواسون جبنة", 
    price: 12.0, 
    category: "meals", 
    icon: "", 
    color: "#dda15e",
    recipe: [
      { ingredientId: "frozen_croissant", quantity: 1 },
      { ingredientId: "cheese", quantity: 20 }
    ]
  },
  { 
    id: "15", 
    name: "كرواسون سادة", 
    price: 10.0, 
    category: "meals", 
    icon: "", 
    color: "#bc6c25",
    recipe: [
      { ingredientId: "frozen_croissant", quantity: 1 }
    ]
  },
  { 
    id: "16", 
    name: "أصابع موزاريلا", 
    price: 18.0, 
    category: "meals", 
    icon: "", 
    color: "#ffbe0b",
    recipe: [
      { ingredientId: "cheese", quantity: 80 }
    ]
  },

  // Sweets
  { 
    id: "17", 
    name: "كيكة العسل", 
    price: 25.0, 
    category: "sweets", 
    icon: "", 
    color: "#ffb703",
    recipe: [
      { ingredientId: "honey_cake_slice", quantity: 1 }
    ]
  },
  { 
    id: "18", 
    name: "تشيز كيك سان سيباستيان", 
    price: 28.0, 
    category: "sweets", 
    icon: "", 
    color: "#f1c0e8",
    recipe: [
      { ingredientId: "cheesecake_slice", quantity: 1 }
    ]
  },
  { 
    id: "19", 
    name: "وافل شوكولاتة نوتيلا", 
    price: 26.0, 
    category: "sweets", 
    icon: "", 
    color: "#7f5539",
    recipe: [
      { ingredientId: "waffle_mix", quantity: 100 },
      { ingredientId: "nutella", quantity: 30 }
    ]
  },
  { 
    id: "20", 
    name: "بانكيك كلاسيك", 
    price: 20.0, 
    category: "sweets", 
    icon: "", 
    color: "#dda15e",
    recipe: [
      { ingredientId: "waffle_mix", quantity: 80 },
      { ingredientId: "honey", quantity: 15 }
    ]
  },

  // Sandwiches
  { 
    id: "21", 
    name: "ساندوتش كلوب كلاسيك", 
    price: 24.0, 
    category: "sandwiches", 
    icon: "", 
    color: "#a3b18a",
    recipe: [
      { ingredientId: "sliced_bread", quantity: 3 },
      { ingredientId: "chicken_breast", quantity: 50 },
      { ingredientId: "cheese", quantity: 20 }
    ]
  },
  { 
    id: "22", 
    name: "ساندوتش حلومي مشوي", 
    price: 21.0, 
    category: "sandwiches", 
    icon: "", 
    color: "#588157",
    recipe: [
      { ingredientId: "sliced_bread", quantity: 2 },
      { ingredientId: "halloumi", quantity: 60 }
    ]
  },
  { 
    id: "23", 
    name: "ساندوتش تونة حارة", 
    price: 19.0, 
    category: "sandwiches", 
    icon: "", 
    color: "#344e41",
    recipe: [
      { ingredientId: "sliced_bread", quantity: 2 },
      { ingredientId: "tuna", quantity: 50 }
    ]
  }
];
