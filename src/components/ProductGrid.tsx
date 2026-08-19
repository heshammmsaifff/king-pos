import React from "react";
import { Product } from "../data/products";

interface ProductGridProps {
  products: Product[];
  onAddProduct: (product: Product) => void;
  searchTerm: string;
  onSearchChange: (term: string) => void;
}

export const ProductGrid: React.FC<ProductGridProps> = ({
  products,
  onAddProduct,
  searchTerm,
  onSearchChange,
}) => {
  return (
    <div className="menu-column">
      <div className="menu-search-bar">
        <div className="search-input-wrapper">
          <input
            type="text"
            className="search-input"
            placeholder="ابحث عن منتج بالاسم..."
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchTerm && (
            <button
              onClick={() => onSearchChange("")}
              style={{
                position: "absolute",
                left: "15px",
                top: "50%",
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                fontSize: "1.1rem"
              }}
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="products-container">
        {products.length === 0 ? (
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            color: "var(--text-muted)",
            gap: "10px",
            padding: "40px"
          }}>
            <p>لا توجد منتجات تطابق البحث</p>
          </div>
        ) : (
          <div className="products-grid">
            {products.map((product) => (
              <div
                key={product.id}
                className="product-card"
                onClick={() => onAddProduct(product)}
                style={{
                  borderBottom: `4px solid ${product.color || "var(--accent-color)"}`
                }}
              >
                <div className="product-info">
                  <div className="product-name">{product.name}</div>
                  <div className="product-price">{product.price.toFixed(2)} ج.م</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
