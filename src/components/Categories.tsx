import React from "react";
import { Category } from "../data/products";

interface CategoriesProps {
  categories: Category[];
  activeCategory: string;
  onSelectCategory: (id: string) => void;
}

/** Direct horizontal category filter bar for the POS workspace. */
export const Categories: React.FC<CategoriesProps> = ({
  categories,
  activeCategory,
  onSelectCategory,
}) => {
  const real = categories.filter((c) => c.id !== "all");

  return (
    <div className="categories-container">
      <div
        className={`category-card ${activeCategory === "all" ? "active" : ""}`}
        onClick={() => onSelectCategory("all")}
      >
        <span className="category-name">جميع الأصناف</span>
      </div>
      {real.map((c) => (
        <div
          key={c.id}
          className={`category-card ${activeCategory === c.id ? "active" : ""}`}
          onClick={() => onSelectCategory(c.id)}
        >
          <span className="category-name">{c.name}</span>
        </div>
      ))}
    </div>
  );
};
