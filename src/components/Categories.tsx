import React, { useState } from "react";
import { Category } from "../data/products";

interface CategoriesProps {
  categories: Category[];
  activeCategory: string;
  onSelectCategory: (id: string) => void;
}

/** Simplified category bar: only three top choices — All / Bar / Kitchen.
 *  Bar and Kitchen open a modal that lists that side's categories; picking one
 *  filters the products to it. Keeps the menu simple even with many categories. */
export const Categories: React.FC<CategoriesProps> = ({
  categories,
  activeCategory,
  onSelectCategory,
}) => {
  const [modalDest, setModalDest] = useState<"bar" | "kitchen" | null>(null);

  const real = categories.filter((c) => c.id !== "all");
  const barCats = real.filter((c) => (c.destination || "kitchen") === "bar");
  const kitchenCats = real.filter((c) => (c.destination || "kitchen") === "kitchen");

  const activeCat = categories.find((c) => c.id === activeCategory);
  const activeDest = activeCat && activeCat.id !== "all" ? activeCat.destination || "kitchen" : null;

  const pick = (id: string) => {
    onSelectCategory(id);
    setModalDest(null);
  };

  const modalCats = modalDest === "bar" ? barCats : kitchenCats;

  return (
    <>
      <div className="categories-container">
        <div
          className={`category-card ${activeCategory === "all" ? "active" : ""}`}
          onClick={() => pick("all")}
        >
          <span className="category-name">جميع الأصناف</span>
        </div>
        <div
          className={`category-card ${activeDest === "bar" ? "active" : ""}`}
          onClick={() => setModalDest("bar")}
        >
          <span className="category-name">البار ☕</span>
        </div>
        <div
          className={`category-card ${activeDest === "kitchen" ? "active" : ""}`}
          onClick={() => setModalDest("kitchen")}
        >
          <span className="category-name">المطبخ 🍳</span>
        </div>

        {/* Currently-selected specific category (tap to clear back to All). */}
        {activeCat && activeCategory !== "all" && (
          <div className="category-card active" onClick={() => pick("all")} title="إلغاء التصفية">
            <span className="category-name">{activeCat.name} ✕</span>
          </div>
        )}
      </div>

      {modalDest && (
        <div className="modal-overlay" onClick={() => setModalDest(null)}>
          <div className="modal-content" style={{ maxWidth: "520px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{modalDest === "bar" ? "أقسام البار" : "أقسام المطبخ"}</h3>
              <button className="modal-close" onClick={() => setModalDest(null)}>×</button>
            </div>
            <div className="modal-body">
              {modalCats.length === 0 ? (
                <p style={{ textAlign: "center", color: "var(--text-secondary)" }}>
                  لا توجد أقسام في {modalDest === "bar" ? "البار" : "المطبخ"} بعد.
                </p>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "10px" }}>
                  {modalCats.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => pick(c.id)}
                      style={{
                        padding: "16px 12px",
                        borderRadius: "var(--radius-md)",
                        border: `1px solid ${activeCategory === c.id ? "var(--accent-color)" : "var(--border-color)"}`,
                        backgroundColor: activeCategory === c.id ? "var(--accent-color)" : "var(--bg-tertiary)",
                        color: activeCategory === c.id ? "#fff" : "var(--text-primary)",
                        cursor: "pointer",
                        fontWeight: "bold",
                        fontSize: "0.95rem",
                      }}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
