import React, { useState, useEffect, useRef } from "react";
import { Product, Category, RecipeItem } from "../data/products";
import { Ingredient, UnitType, formatStock, costUnit, formatPackages } from "../data/inventory";
import * as api from "../lib/api";
import { ReportsPanel } from "./ReportsPanel";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { smartPrint } from "../lib/receipt-printer";

/** Restock/edit unit value meaning "count of the material's package". */
const PKG_UNIT = "__pkg__";

interface AdminPageProps {
  categories: Category[];
  products: Product[];
  ingredients: Ingredient[];
  spaces: api.TableRoom[];
  taxEnabled: boolean;
  taxRate: number;
  supervisorPin: string;
  pinProtectionEnabled: boolean;
  restaurantName: string;
  printerName: string;
  barPrinterName: string;
  kitchenPrinterName: string;
  cashiers: Array<{ username: string, name: string, password: string }>;
  onClose: () => void;
  onAddCategory: (category: Category) => void;
  onDeleteCategory: (categoryId: string) => void;
  onAddProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onAddIngredient: (ingredient: Ingredient) => void;
  onDeleteIngredient: (ingredientId: string) => void;
  onRestock: (ingredientId: string, amount: number) => void;
  onSetStock: (ingredientId: string, stock: number) => void;
  onSetCost: (ingredientId: string, cost: number) => void;
  onChangeUnit: (ingredientId: string, unitType: UnitType, unitLabel: string, factor: number) => void;
  onSetPackage: (ingredientId: string, size: number, label: string) => void;
  onAddTableNamed: (name: string) => void;
  onAddRoom: (name: string, hourlyRate: number) => void;
  onUpdateSpace: (space: api.TableRoom) => void;
  onDeleteSpace: (id: string) => void;
  onReorderSpaces: (ids: string[]) => void;
  onSaveSettings: (settings: api.AppSettings) => void;
  onAddCashier: (username: string, name: string, password: string) => void;
  onUpdateCashier: (username: string, name: string, password: string) => void;
  onDeleteCashier: (username: string) => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  categories,
  products,
  ingredients,
  spaces,
  taxEnabled,
  taxRate,
  supervisorPin,
  pinProtectionEnabled,
  restaurantName,
  printerName,
  barPrinterName,
  kitchenPrinterName,
  cashiers,
  onClose,
  onAddCategory,
  onDeleteCategory,
  onAddProduct,
  onDeleteProduct,
  onAddIngredient,
  onDeleteIngredient,
  onRestock,
  onSetStock,
  onSetCost,
  onChangeUnit,
  onSetPackage,
  onAddTableNamed,
  onAddRoom,
  onUpdateSpace,
  onDeleteSpace,
  onReorderSpaces,
  onSaveSettings,
  onAddCashier,
  onUpdateCashier,
  onDeleteCashier,
}) => {
  const [activeTab, setActiveTab] = useState<"products" | "categories" | "ingredients" | "tables" | "cashiers" | "logs" | "shifts" | "reports" | "settings" | "financials">("products");

  // Category Form State
  const [catName, setCatName] = useState<string>("");
  const [catDestination, setCatDestination] = useState<"bar" | "kitchen">("kitchen");

  // Product Form State
  const [prodName, setProdName] = useState<string>("");
  const [prodPrice, setProdPrice] = useState<string>("");
  const [prodMinPrice, setProdMinPrice] = useState<string>("");
  const [prodCategory, setProdCategory] = useState<string>("");
  const [prodColor, setProdColor] = useState<string>("#f35b04");
  const [prodRecipe, setProdRecipe] = useState<RecipeItem[]>([]);
  // When set, the product form is editing this existing product (keeps its id).
  const [editProdId, setEditProdId] = useState<string | null>(null);

  // Category edit state (inline rename)
  const [editCatId, setEditCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState<string>("");

  // Ingredient Form State
  const [ingName, setIngName] = useState<string>("");
  const [ingUnitType, setIngUnitType] = useState<UnitType>("weight");
  const [ingUnitLabel, setIngUnitLabel] = useState<string>("جرام");
  const [ingInitialStock, setIngInitialStock] = useState<string>("");
  const [ingMinAlert, setIngMinAlert] = useState<string>("");
  // Cost per kg / liter / piece (converted to per lowest unit on save)
  const [ingCost, setIngCost] = useState<string>("");

  // Restock Form State
  const [restockIngId, setRestockIngId] = useState<string | null>(null);
  const [restockAmount, setRestockAmount] = useState<string>("");
  const [restockUnit, setRestockUnit] = useState<string>("");
  // "add" = تزويد (adds to stock), "set" = تعديل الرصيد (replaces it)
  const [restockMode, setRestockMode] = useState<"add" | "set">("add");

  // Tables & Rooms Form State
  const [tableNameInput, setTableNameInput] = useState<string>("");
  const [roomNameInput, setRoomNameInput] = useState<string>("");
  const [roomRateInput, setRoomRateInput] = useState<string>("");
  const [editSpaceId, setEditSpaceId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>("");
  const [editRate, setEditRate] = useState<string>("");

  // Cashier Form State
  const [cashierUser, setCashierUser] = useState<string>("");
  const [cashierNameInput, setCashierNameInput] = useState<string>("");
  const [cashierPass, setCashierPass] = useState<string>("");

  // Cashier edit state
  const [editCashierUser, setEditCashierUser] = useState<string | null>(null);
  const [editCashierName, setEditCashierName] = useState<string>("");
  const [editCashierPass, setEditCashierPass] = useState<string>("");

  // General Settings Edit State (Initialized from props)
  const [adminTaxEnabled, setAdminTaxEnabled] = useState<boolean>(taxEnabled);
  const [adminTaxRate, setAdminTaxRate] = useState<string>(taxRate.toString());
  const [adminSupervisorPin, setAdminSupervisorPin] = useState<string>(supervisorPin);
  const [adminPinProtectionEnabled, setAdminPinProtectionEnabled] = useState<boolean>(pinProtectionEnabled);
  const [adminRestaurantName, setAdminRestaurantName] = useState<string>(restaurantName);
  const [adminPrinterName, setAdminPrinterName] = useState<string>(printerName);
  const [adminBarPrinter, setAdminBarPrinter] = useState<string>(barPrinterName);
  const [adminKitchenPrinter, setAdminKitchenPrinter] = useState<string>(kitchenPrinterName);

  // Deletion logs local read state
  const [deletionLogs, setDeletionLogs] = useState<any[]>([]);

  // Shift history local read state
  const [shiftHistoryLogs, setShiftHistoryLogs] = useState<any[]>([]);

  useEffect(() => {
    if (activeTab === "logs") {
      // The audit trail lives in the database (a fresh database starts empty).
      api.getDeletionLogs()
        .then((logs) => setDeletionLogs(logs))
        .catch((e) => console.error("Error loading deletion logs:", e));
    } else if (activeTab === "shifts" || activeTab === "financials") {
      // Closed shifts now come from SQLite.
      api.getShiftHistory()
        .then((history) => setShiftHistoryLogs(history))
        .catch((e) => console.error("Error loading shift history:", e));
    }
  }, [activeTab]);

  // Sync settings states when props change
  useEffect(() => {
    setAdminTaxEnabled(taxEnabled);
    setAdminTaxRate(taxRate.toString());
    setAdminSupervisorPin(supervisorPin);
    setAdminPinProtectionEnabled(pinProtectionEnabled);
    setAdminRestaurantName(restaurantName || "");
    setAdminPrinterName(printerName || "");
    setAdminBarPrinter(barPrinterName || "");
    setAdminKitchenPrinter(kitchenPrinterName || "");
  }, [taxEnabled, taxRate, supervisorPin, pinProtectionEnabled, restaurantName, printerName, barPrinterName, kitchenPrinterName]);

  // Recipe helpers
  const handleAddRecipeIngredient = (ingredientId: string) => {
    if (prodRecipe.some((item) => item.ingredientId === ingredientId)) return;
    setProdRecipe((prev) => [...prev, { ingredientId, quantity: 0 }]);
  };

  const handleRemoveRecipeIngredient = (ingredientId: string) => {
    setProdRecipe((prev) => prev.filter((item) => item.ingredientId !== ingredientId));
  };

  const handleUpdateRecipeQuantity = (ingredientId: string, quantity: number) => {
    setProdRecipe((prev) =>
      prev.map((item) =>
        item.ingredientId === ingredientId ? { ...item, quantity } : item
      )
    );
  };

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName) {
      toast.error("الرجاء إدخال اسم القسم.");
      return;
    }
    const newId = `cat_${Date.now()}`;
    onAddCategory({ id: newId, name: catName, icon: "", destination: catDestination });
    setCatName("");
    setCatDestination("kitchen");
    toast.success("تم إضافة القسم الجديد بنجاح!");
  };

  // Change an existing category's destination (bar/kitchen). save_category is an
  // upsert and re-routes all products in the category to the new destination.
  const handleChangeCategoryDestination = (cat: Category, destination: "bar" | "kitchen") => {
    onAddCategory({ ...cat, destination });
    toast.success(`تم توجيه قسم "${cat.name}" إلى ${destination === "bar" ? "البار" : "المطبخ"}.`);
  };

  const startEditCategory = (cat: Category) => {
    setEditCatId(cat.id);
    setEditCatName(cat.name);
  };

  const saveEditCategory = (cat: Category) => {
    const name = editCatName.trim();
    if (!name) {
      toast.error("اسم القسم لا يمكن أن يكون فارغاً.");
      return;
    }
    onAddCategory({ ...cat, name });
    setEditCatId(null);
    toast.success("تم تعديل اسم القسم.");
  };

  const handleAddProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceVal = parseFloat(prodPrice);
    if (!prodName || isNaN(priceVal) || priceVal <= 0 || !prodCategory) {
      toast.error("الرجاء ملء جميع الحقول المطلوبة بشكل صحيح.");
      return;
    }

    // Ingredients are OPTIONAL — a product can be sold without a recipe (nothing
    // is deducted from stock when it sells). The admin can add a recipe later.
    const filteredRecipe = prodRecipe.filter((item) => item.quantity > 0);

    const minPriceVal = parseFloat(prodMinPrice);
    const minPrice = isNaN(minPriceVal) || minPriceVal < 0 ? 0 : minPriceVal;
    if (minPrice > priceVal) {
      toast.error("أقل سعر مسموح لا يمكن أن يكون أكبر من سعر البيع.");
      return;
    }

    const savedProduct: Product = {
      id: editProdId || `prod_${Date.now()}`,
      name: prodName,
      price: priceVal,
      minPrice,
      category: prodCategory,
      icon: "",
      color: prodColor,
      recipe: filteredRecipe,
    };

    // Review dialog before confirming — with the recipe if any, or a clear
    // warning that the product will have no ingredients (editable anytime).
    const catName = categories.find((c) => c.id === prodCategory)?.name || "—";
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
    const rowsHtml = filteredRecipe
      .map((r) => {
        const ing = ingredients.find((i) => i.id === r.ingredientId);
        if (!ing) return "";
        const unit = ing.unitType === "weight" ? "جرام" : ing.unitType === "liquid" ? "مل" : ing.unitLabel;
        return `<tr><td style="padding:4px 10px;text-align:right;">${esc(ing.name)}</td><td style="padding:4px 10px;color:#64748b;">${r.quantity} ${esc(unit)}</td></tr>`;
      })
      .join("");
    const summaryHtml = `
      <div style="text-align:right;font-size:0.95rem;line-height:1.9;">
        <div><b>الاسم:</b> ${esc(prodName)}</div>
        <div><b>القسم:</b> ${esc(catName)}</div>
        <div><b>السعر:</b> ${priceVal.toFixed(2)} ج.م</div>
        ${minPrice > 0 ? `<div><b>أقل سعر مسموح:</b> ${minPrice.toFixed(2)} ج.م</div>` : ""}
      </div>`;
    const hasRecipe = filteredRecipe.length > 0;
    const detailHtml = hasRecipe
      ? `${summaryHtml}<hr style="margin:12px 0;border-color:#e2e8f0;"/>
         <div style="text-align:right;font-weight:bold;margin-bottom:6px;">الخامات (تُخصم من المخزون عند البيع):</div>
         <table style="width:100%;border-collapse:collapse;font-size:0.9rem;">${rowsHtml}</table>`
      : `${summaryHtml}<hr style="margin:12px 0;border-color:#e2e8f0;"/>
         <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:10px;color:#92400e;font-weight:bold;text-align:center;">
           ⚠️ سيتم ${editProdId ? "حفظ" : "إضافة"} المنتج <u>بدون خامات</u>.<br/>لن يُخصم أي مخزون عند بيعه. يمكنك التعديل لاحقًا وإضافة الخامات في أي وقت.
         </div>`;

    const result = await Swal.fire({
      title: editProdId ? "مراجعة تعديل المنتج" : "مراجعة المنتج قبل الإضافة",
      html: detailHtml,
      icon: hasRecipe ? "question" : "warning",
      showCancelButton: true,
      confirmButtonText: editProdId ? "تأكيد التعديل" : "تأكيد الإضافة",
      cancelButtonText: "رجوع للتعديل",
      confirmButtonColor: hasRecipe ? "#22c55e" : "#f59e0b",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
    });
    if (!result.isConfirmed) return;

    onAddProduct(savedProduct);
    resetProductForm();
    toast.success(editProdId ? "تم تعديل المنتج بنجاح!" : "تم إضافة المنتج الجديد بنجاح!");
  };

  const resetProductForm = () => {
    setEditProdId(null);
    setProdName("");
    setProdPrice("");
    setProdMinPrice("");
    setProdCategory("");
    setProdColor("#f35b04");
    setProdRecipe([]);
  };

  const startEditProduct = (prod: Product) => {
    setEditProdId(prod.id);
    setProdName(prod.name);
    setProdPrice(String(prod.price));
    setProdMinPrice(prod.minPrice ? String(prod.minPrice) : "");
    setProdCategory(prod.category);
    setProdColor(prod.color || "#f35b04");
    setProdRecipe(prod.recipe.map((r) => ({ ...r })));
    // Bring the form into view on smaller screens.
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddIngredientSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const initialStockVal = parseFloat(ingInitialStock);
    const minAlertVal = parseFloat(ingMinAlert);

    if (!ingName || isNaN(initialStockVal) || initialStockVal < 0 || isNaN(minAlertVal) || minAlertVal < 0) {
      toast.error("الرجاء إدخال اسم الخامة والكميات بشكل صحيح.");
      return;
    }

    let finalStock = initialStockVal;
    let finalAlert = minAlertVal;

    if (ingUnitType === "weight" && ingUnitLabel === "كجم") {
      finalStock = initialStockVal * 1000;
      finalAlert = minAlertVal * 1000;
    } else if (ingUnitType === "liquid" && ingUnitLabel === "لتر") {
      finalStock = initialStockVal * 1000;
      finalAlert = minAlertVal * 1000;
    }

    // Cost is optional (blank = 0) and entered per kg / liter / piece.
    const costVal = ingCost.trim() === "" ? 0 : parseFloat(ingCost);
    if (isNaN(costVal) || costVal < 0) {
      toast.error("الرجاء إدخال تكلفة صحيحة.");
      return;
    }
    const unitLabel = ingUnitType === "weight" ? "جرام" : ingUnitType === "liquid" ? "مل" : ingUnitLabel;

    const newIngredient: Ingredient = {
      id: `ing_${Date.now()}`,
      name: ingName,
      stock: finalStock,
      unitType: ingUnitType,
      unitLabel,
      minStockAlert: finalAlert,
      costPerUnit: costVal / costUnit(ingUnitType, unitLabel).factor,
    };

    onAddIngredient(newIngredient);

    setIngName("");
    setIngInitialStock("");
    setIngMinAlert("");
    setIngCost("");
    toast.success("تم إضافة الخامة الجديدة بنجاح للمخزن!");
  };

  const handleRestockSubmit = async (ing: Ingredient) => {
    const amountVal = parseFloat(restockAmount);
    if (isNaN(amountVal) || amountVal < 0 || (restockMode === "add" && amountVal === 0)) {
      toast.error(restockMode === "add" ? "الرجاء إدخال كمية صحيحة أكبر من الصفر." : "الرجاء إدخال رصيد صحيح (صفر أو أكثر).");
      return;
    }

    let finalAmount = amountVal;
    if (restockUnit === PKG_UNIT && ing.packageSize) {
      finalAmount = amountVal * ing.packageSize;
    } else if (ing.unitType === "weight" && restockUnit === "كجم") {
      finalAmount = amountVal * 1000;
    } else if (ing.unitType === "liquid" && restockUnit === "لتر") {
      finalAmount = amountVal * 1000;
    }

    // Confirm the converted amount so a kg/gram mix-up (×1000) is caught before
    // saving; warn loudly when it is unusually large (≥ 50 kg/L or 500 pieces).
    const newStock = restockMode === "set" ? finalAmount : ing.stock + finalAmount;
    const isHuge = finalAmount >= (ing.unitType === "discrete" ? 500 : 50000);
    const fmt = (n: number) => {
      const pk = formatPackages({ ...ing, stock: n });
      return formatStock(n, ing.unitType, ing.unitLabel) + (pk ? ` (${pk})` : "");
    };
    const confirm = await Swal.fire({
      title: restockMode === "set" ? "تأكيد تعديل الرصيد" : "تأكيد التزويد",
      html: `<div style="text-align:right;line-height:2;">
          <div><b>${ing.name}</b></div>
          <div>${restockMode === "set" ? "الرصيد الجديد" : "الكمية المضافة"}: <b>${fmt(finalAmount)}</b></div>
          <div>الرصيد بعد الحفظ: <b>${fmt(newStock)}</b></div>
          ${isHuge ? `<div style="margin-top:8px;background:#fee2e2;border:1px solid #ef4444;border-radius:8px;padding:8px;color:#991b1b;font-weight:bold;">⚠️ الكمية كبيرة جدًا. تأكد إن الوحدة صحيحة (جرام أم كيلو).</div>` : ""}
        </div>`,
      icon: isHuge ? "warning" : "question",
      showCancelButton: true,
      confirmButtonText: "تأكيد",
      cancelButtonText: "رجوع",
      confirmButtonColor: isHuge ? "#ef4444" : "#22c55e",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
    });
    if (!confirm.isConfirmed) return;

    const unitText =
      restockUnit === PKG_UNIT ? ing.packageLabel || "عبوة" : ing.unitType === "discrete" ? ing.unitLabel : restockUnit;
    setRestockIngId(null);
    setRestockAmount("");
    if (restockMode === "set") {
      onSetStock(ing.id, finalAmount);
      toast.success(`تم تعديل رصيد ${ing.name} إلى ${amountVal} ${unitText}.`);
    } else {
      onRestock(ing.id, finalAmount);
      toast.success(`تمت إضافة ${amountVal} ${unitText} إلى مخزون ${ing.name} بنجاح!`);
    }
  };

  const handleResetStock = (ing: Ingredient) => {
    Swal.fire({
      title: "تصفير الرصيد؟",
      text: `سيتم جعل رصيد "${ing.name}" صفر (الخامة نفسها لن تُحذف).`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "نعم، صفّر الرصيد",
      cancelButtonText: "إلغاء",
    }).then((result) => {
      if (result.isConfirmed) {
        onSetStock(ing.id, 0);
        toast.success(`تم تصفير رصيد ${ing.name}.`);
      }
    });
  };

  const handleEditCost = async (ing: Ingredient) => {
    const { factor, label } = costUnit(ing.unitType, ing.unitLabel);
    const current = (ing.costPerUnit ?? 0) * factor;
    const result = await Swal.fire({
      title: `تكلفة ${ing.name}`,
      text: `سعر الشراء لكل 1 ${label} (ج.م):`,
      input: "number",
      inputValue: current ? String(+current.toFixed(4)) : "",
      inputAttributes: { min: "0", step: "any" },
      showCancelButton: true,
      confirmButtonText: "حفظ",
      cancelButtonText: "إلغاء",
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
      inputValidator: (v) => {
        const n = parseFloat(v);
        return v.trim() === "" || isNaN(n) || n < 0 ? "الرجاء إدخال تكلفة صحيحة (صفر أو أكثر)." : null;
      },
    });
    if (!result.isConfirmed) return;
    onSetCost(ing.id, parseFloat(result.value) / factor);
    toast.success(`تم حفظ تكلفة ${ing.name}.`);
  };

  // Change a material's unit (e.g. زجاجة → مل). The admin states how much ONE
  // old unit equals in the new unit; stock, recipes and cost are converted.
  const handleChangeUnit = async (ing: Ingredient) => {
    // [value, type, stored label, display multiplier to the stored unit]
    const options: [string, UnitType, string, number][] = [
      ["جرام", "weight", "جرام", 1],
      ["كجم", "weight", "جرام", 1000],
      ["مل", "liquid", "مل", 1],
      ["لتر", "liquid", "مل", 1000],
      ["حبة", "discrete", "حبة", 1],
      ["علبة", "discrete", "علبة", 1],
      ["كيس", "discrete", "كيس", 1],
      ["باكو", "discrete", "باكو", 1],
      ["زجاجة", "discrete", "زجاجة", 1],
      ["قطعة", "discrete", "قطعة", 1],
    ];
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
    const oldUnit = esc(ing.unitLabel);
    const result = await Swal.fire({
      title: `تغيير وحدة ${esc(ing.name)}`,
      html: `<div style="text-align:right;line-height:2;font-size:0.95rem;">
          <div>الوحدة الحالية: <b>${oldUnit}</b> — الرصيد: <b>${esc(formatStock(ing.stock, ing.unitType, ing.unitLabel))}</b></div>
          <label>الوحدة الجديدة:</label>
          <select id="unit-new" class="swal2-select" style="width:100%;margin:4px 0 10px;">
            ${options.map(([v]) => `<option value="${v}">${v}</option>`).join("")}
          </select>
          <label>كل 1 ${oldUnit} = كام <span id="unit-new-label">جرام</span>؟</label>
          <input id="unit-factor" type="number" min="0" step="any" class="swal2-input" style="width:100%;margin:4px 0;" placeholder="مثال: 750" />
          <div style="font-size:0.8rem;color:#64748b;">الرصيد والوصفات وحد التنبيه والتكلفة هيتحولوا تلقائيًا.</div>
        </div>`,
      didOpen: () => {
        const sel = document.getElementById("unit-new") as HTMLSelectElement;
        const lbl = document.getElementById("unit-new-label")!;
        sel.addEventListener("change", () => (lbl.textContent = sel.value));
      },
      preConfirm: () => {
        const sel = (document.getElementById("unit-new") as HTMLSelectElement).value;
        const n = parseFloat((document.getElementById("unit-factor") as HTMLInputElement).value);
        if (isNaN(n) || n <= 0) {
          Swal.showValidationMessage("الرجاء إدخال رقم أكبر من الصفر.");
          return false;
        }
        const opt = options.find(([v]) => v === sel)!;
        return { unitType: opt[1], unitLabel: opt[2], factor: n * opt[3], shown: `${n} ${sel}` };
      },
      showCancelButton: true,
      confirmButtonText: "متابعة",
      cancelButtonText: "إلغاء",
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
    });
    if (!result.isConfirmed || !result.value) return;
    const { unitType, unitLabel, factor, shown } = result.value;

    const usedIn = products.filter((p) => p.recipe.some((r) => r.ingredientId === ing.id)).length;
    const newStock = formatStock(ing.stock * factor, unitType, unitLabel);
    const confirm = await Swal.fire({
      title: "تأكيد تغيير الوحدة",
      html: `<div style="text-align:right;line-height:2;">
          <div>1 ${oldUnit} = <b>${esc(shown)}</b></div>
          <div>الرصيد الجديد: <b>${esc(newStock)}</b></div>
          <div>الوصفات اللي هتتحوّل: <b>${usedIn}</b> منتج</div>
        </div>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "تأكيد",
      cancelButtonText: "رجوع",
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
    });
    if (!confirm.isConfirmed) return;
    onChangeUnit(ing.id, unitType, unitLabel, factor);
  };

  // Define the package the material is bought in: its name and how many
  // g / ml / pieces one package holds. Blank size clears it.
  const handleEditPackage = async (ing: Ingredient) => {
    const labels = ["زجاجة", "علبة", "كيس", "باكو", "كرتونة", "جركن", "شوال"];
    const base = ing.unitLabel;
    const current = ing.packageLabel || labels[0];
    const result = await Swal.fire({
      title: `عبوة ${ing.name}`,
      html: `<div style="text-align:right;line-height:2;font-size:0.95rem;">
          <label>نوع العبوة:</label>
          <select id="pkg-label" class="swal2-select" style="width:100%;margin:4px 0 10px;">
            ${labels.map((l) => `<option value="${l}" ${l === current ? "selected" : ""}>${l}</option>`).join("")}
          </select>
          <label>العبوة الواحدة فيها كام ${base}؟</label>
          <input id="pkg-size" type="number" min="0" step="any" class="swal2-input" style="width:100%;margin:4px 0;"
            placeholder="مثال: 750" value="${ing.packageSize || ""}" />
          <div style="font-size:0.8rem;color:#64748b;">اتركها فاضية لإلغاء العبوة. الرصيد والوصفات هيفضلوا بال${base}.</div>
        </div>`,
      preConfirm: () => {
        const label = (document.getElementById("pkg-label") as HTMLSelectElement).value;
        const raw = (document.getElementById("pkg-size") as HTMLInputElement).value.trim();
        const size = raw === "" ? 0 : parseFloat(raw);
        if (isNaN(size) || size < 0) {
          Swal.showValidationMessage("الرجاء إدخال رقم صحيح.");
          return false;
        }
        return { label, size };
      },
      showCancelButton: true,
      confirmButtonText: "حفظ",
      cancelButtonText: "إلغاء",
      confirmButtonColor: "#22c55e",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
    });
    if (!result.isConfirmed || !result.value) return;
    const { label, size } = result.value;
    onSetPackage(ing.id, size, label);
    toast.success(size > 0 ? `تم: 1 ${label} = ${size} ${base}` : "تم إلغاء العبوة.");
  };

  const handleStartRestock = (ing: Ingredient, mode: "add" | "set" = "add") => {
    setRestockIngId(ing.id);
    setRestockMode(mode);
    // Default to the same base unit used everywhere else (recipes, stock), so a
    // number typed in grams/ml isn't silently multiplied by 1000.
    // "set" pre-fills the current stock in that unit.
    // Purchases ("add") default to whole packages when one is set (6 زجاجات);
    // the confirm dialog shows the converted ml/g before saving.
    setRestockAmount(mode === "set" ? String(ing.stock) : "");
    if (mode === "add" && ing.packageSize) {
      setRestockUnit(PKG_UNIT);
    } else if (ing.unitType === "weight") {
      setRestockUnit("جرام");
    } else if (ing.unitType === "liquid") {
      setRestockUnit("مل");
    } else {
      setRestockUnit(ing.unitLabel);
    }
  };

  const handleAddTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = tableNameInput.trim();
    if (!trimmed) {
      toast.error("الرجاء إدخال اسم/رقم الطاولة.");
      return;
    }
    onAddTableNamed(trimmed);
    setTableNameInput("");
  };

  const handleAddRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = roomNameInput.trim();
    const rate = parseFloat(roomRateInput);
    if (!name) {
      toast.error("الرجاء إدخال اسم الغرفة.");
      return;
    }
    if (isNaN(rate) || rate < 0) {
      toast.error("الرجاء إدخال سعر ساعة صحيح.");
      return;
    }
    onAddRoom(name, rate);
    setRoomNameInput("");
    setRoomRateInput("");
  };

  const startEditSpace = (space: api.TableRoom) => {
    setEditSpaceId(space.id);
    setEditName(space.name);
    setEditRate(space.hourly_rate != null ? String(space.hourly_rate) : "");
  };

  const saveEditSpace = (space: api.TableRoom) => {
    const name = editName.trim();
    if (!name) {
      toast.error("الاسم لا يمكن أن يكون فارغاً.");
      return;
    }
    const rate = space.type === "ps_room" ? parseFloat(editRate) : null;
    if (space.type === "ps_room" && (rate === null || isNaN(rate) || rate < 0)) {
      toast.error("سعر ساعة غير صحيح.");
      return;
    }
    onUpdateSpace({ ...space, name, hourly_rate: rate });
    setEditSpaceId(null);
  };

  // Move a space up/down in the display order and persist the new order.
  const moveSpace = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= spaces.length) return;
    const ids = spaces.map((s) => s.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    onReorderSpaces(ids);
  };

  const handleAddCashierSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const username = cashierUser.trim().toLowerCase();
    const name = cashierNameInput.trim();
    const password = cashierPass.trim();

    if (!username || !name || !password) {
      toast.error("الرجاء تعبئة كافة حقول الكاشير.");
      return;
    }
    onAddCashier(username, name, password);
    setCashierUser("");
    setCashierNameInput("");
    setCashierPass("");
  };

  const startEditCashier = (c: { username: string; name: string; password: string }) => {
    setEditCashierUser(c.username);
    setEditCashierName(c.name);
    setEditCashierPass(c.password);
  };

  const saveEditCashier = (username: string) => {
    const name = editCashierName.trim();
    const password = editCashierPass.trim();
    if (!name || !password) {
      toast.error("الاسم وكلمة المرور مطلوبان.");
      return;
    }
    onUpdateCashier(username, name, password);
    setEditCashierUser(null);
  };

  const handleTestPrint = async (printer: string, label: string) => {
    const name = printer.trim();
    if (!name) {
      toast.error("اكتب اسم الطابعة أولاً ثم جرّب الطباعة.");
      return;
    }
    const content = `
==========================================
        ${adminRestaurantName || "nu"}
        طباعة تجريبية - ${label}
==========================================
الطابعة : ${name}
التوقيت : ${new Date().toLocaleString("ar-EG")}
------------------------------------------
إذا ظهر هذا الإيصال فالطابعة تعمل بنجاح
==========================================
`;
    try {
      const res = await smartPrint(name, content);
      toast.success(res || "تم إرسال الطباعة التجريبية.");
    } catch (e: any) {
      console.error(e);
      toast.error(typeof e === "string" ? e : "فشل إرسال الطباعة التجريبية.");
    }
  };

  const handleBackup = async () => {
    try {
      const path = await api.backupDatabase();
      Swal.fire({
        title: "تم إنشاء النسخة الاحتياطية بنجاح",
        html: `تم حفظ النسخة في:<br/><code style="font-size:0.72rem; word-break:break-all;">${path}</code>`,
        icon: "success",
        confirmButtonText: "تمام",
        confirmButtonColor: "#0ea5e9",
      });
    } catch (e) {
      console.error(e);
      toast.error("تعذّر إنشاء النسخة الاحتياطية.");
    }
  };

  // Restore / replace the database from a chosen .db file. The current DB is
  // still open, so the new file is staged and applied on the next launch.
  const restoreFileRef = useRef<HTMLInputElement>(null);

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file later
    if (!file) return;

    const confirm = await Swal.fire({
      title: "استبدال قاعدة البيانات؟",
      html: `سيتم استبدال قاعدة البيانات الحالية بالملف:<br/><strong>${file.name}</strong><br/><br/>سيتم أخذ نسخة احتياطية من الحالية تلقائيًا، وتُطبَّق القاعدة الجديدة بعد <strong>إعادة تشغيل البرنامج</strong>.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "نعم، استبدلها",
      cancelButtonText: "إلغاء",
    });
    if (!confirm.isConfirmed) return;

    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
      }
      const base64 = btoa(binary);
      const msg = await api.restoreDatabase(base64);
      await Swal.fire({
        title: "تم استلام قاعدة البيانات",
        html: `${msg}<br/><br/>أغلق البرنامج وافتحه من جديد لتفعيل القاعدة الجديدة.`,
        icon: "success",
        confirmButtonText: "تمام",
        confirmButtonColor: "#0ea5e9",
      });
    } catch (err: any) {
      console.error(err);
      toast.error(typeof err === "string" ? err : "تعذّر استيراد قاعدة البيانات. تأكد أن الملف صحيح.");
    }
  };

  const handleSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rateVal = parseFloat(adminTaxRate);
    const pinVal = adminSupervisorPin.trim();

    if (isNaN(rateVal) || rateVal < 0) {
      toast.error("الرجاء إدخال نسبة ضريبة صحيحة.");
      return;
    }
    if (!pinVal) {
      toast.error("الرجاء إدخال رمز مرور المشرف.");
      return;
    }

    onSaveSettings({
      taxEnabled: adminTaxEnabled,
      taxRate: rateVal,
      supervisorPin: pinVal,
      pinProtectionEnabled: adminPinProtectionEnabled,
      restaurantName: adminRestaurantName,
      printerName: adminPrinterName,
      barPrinterName: adminBarPrinter,
      kitchenPrinterName: adminKitchenPrinter,
    });
  };

  // Reprint the close report of an old (already closed) shift.
  const handleReprintShift = async (sh: any) => {
    if (!printerName.trim()) {
      toast.error("لم يتم تحديد طابعة الفواتير في الإعدادات.");
      return;
    }
    const totalExp = sh.totalExpenses || 0;
    const cap = sh.captainTakeaway || 0;
    const capCard = sh.captainTakeawayCard || 0;
    const cashCombined = (sh.totalSalesCash || 0) + cap;
    const expected = (sh.openingCash || 0) + cashCombined - totalExp;
    const salesTotal = (sh.totalSalesCash || 0) + (sh.totalSalesCard || 0) + cap;
    const diff = sh.difference !== undefined ? sh.difference : (sh.actualCash || 0) - expected;
    const diffText = diff === 0 ? "متطابق" : diff < 0 ? `عجز (${diff.toFixed(2)} ج.م)` : `زيادة (+${diff.toFixed(2)} ج.م)`;

    let kitchenSales = sh.kitchenSales || 0;
    let barSales = sh.barSales || 0;
    if (kitchenSales === 0 && barSales === 0 && Array.isArray(sh.soldItems) && sh.soldItems.length > 0) {
      sh.soldItems.forEach((it: any) => {
        const dest = it.destination || products?.find((p) => p.id === it.productId)?.destination || "kitchen";
        const amt = (Number(it.price) || 0) * (Number(it.quantity) || 1);
        if (dest === "bar") barSales += amt;
        else kitchenSales += amt;
      });
    }

    const content = `
==========================================
       ${restaurantName || "nu"}
       تقرير إغلاق الوردية (إعادة طباعة)
==========================================
رقم الوردية: ${sh.seq ?? String(sh.id).replace("shift_", "")}
الموظف     : ${sh.openedByName || "-"}
تاريخ الفتح: ${sh.openedAt || "-"}
تاريخ القفل: ${sh.closedAt || "-"}
------------------------------------------
مبلغ فتح الدرج  : ${(sh.openingCash || 0).toFixed(2)} ج.م
مبيعات كاش (كاشير): ${(sh.totalSalesCash || 0).toFixed(2)} ج.م
${cap > 0 ? `تيك أواي كابتن (نقدي): ${cap.toFixed(2)} ج.م\nإجمالي الكاش       : ${cashCombined.toFixed(2)} ج.م\n` : ""}مبيعات فيزا/إلكتروني: ${(sh.totalSalesCard || 0).toFixed(2)} ج.م
${capCard > 0 ? `منها تيك أواي كابتن: ${capCard.toFixed(2)} ج.م\n` : ""}مبيعات المطبخ    : ${kitchenSales.toFixed(2)} ج.م
مبيعات البار     : ${barSales.toFixed(2)} ج.م
مجموع المبيعات  : ${salesTotal.toFixed(2)} ج.م
عدد الفواتير    : ${sh.salesCount || 0}
إجمالي المصروفات: ${totalExp.toFixed(2)} ج.م
------------------------------------------
الدرج المتوقع   : ${expected.toFixed(2)} ج.م
الدرج الفعلي    : ${(sh.actualCash ?? 0).toFixed(2)} ج.م
------------------------------------------
النتيجة        : ${diffText}
==========================================
`;
    try {
      await smartPrint(printerName, content);
      toast.success("تمت إعادة طباعة تقرير الوردية.");
    } catch (e) {
      console.error(e);
      toast.error("تعذّرت إعادة الطباعة.");
    }
  };

  const handleUnitTypeChange = (type: UnitType) => {
    setIngUnitType(type);
    if (type === "weight") {
      setIngUnitLabel("جرام");
    } else if (type === "liquid") {
      setIngUnitLabel("مل");
    } else {
      setIngUnitLabel("حبة");
    }
  };

  return (
    <div style={{
      width: "100%",
      height: "100vh",
      backgroundColor: "var(--bg-primary)",
      display: "flex",
      flexDirection: "column",
      color: "var(--text-primary)",
      fontFamily: "inherit",
      boxSizing: "border-box"
    }}>
      {/* Top Header Row */}
      <div style={{
        padding: "15px 30px",
        backgroundColor: "var(--bg-secondary)",
        borderBottom: "1px solid var(--border-color)",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center"
      }}>
        <h2 style={{ fontSize: "1.4rem", fontWeight: "900", margin: 0, color: "var(--accent-color)" }}>لوحة الإدارة والتحكم</h2>
        <button className="btn-secondary" onClick={onClose} style={{ padding: "8px 20px" }}>
          العودة لنظام البيع
        </button>
      </div>

      {/* Main Container */}
      <div style={{
        display: "flex",
        flexDirection: "row-reverse",
        flex: 1,
        overflow: "hidden"
      }}>
        {/* Right Sidebar navigation */}
        <div style={{
          width: "240px",
          borderLeft: "1px solid var(--border-color)",
          backgroundColor: "var(--bg-secondary)",
          display: "flex",
          flexDirection: "column",
          overflowY: "auto"
        }}>
          {[
            { id: "products", label: "إدارة المنتجات" },
            { id: "categories", label: "إدارة الأقسام" },
            { id: "ingredients", label: "إدارة خامات المخزن" },
            { id: "tables", label: "الطاولات والغرف" },
            { id: "cashiers", label: "إدارة الكاشيرية" },
            { id: "logs", label: "سجل الإلغاءات" },
            { id: "shifts", label: "سجل الورديات" },
            { id: "reports", label: "التقارير الشاملة" },
            { id: "financials", label: "التقارير المالية" },
            { id: "settings", label: "الإعدادات العامة" }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              style={{
                width: "100%",
                padding: "18px 20px",
                textAlign: "right",
                background: activeTab === tab.id ? "var(--bg-tertiary)" : "none",
                border: "none",
                borderRight: activeTab === tab.id ? "4px solid var(--accent-color)" : "4px solid transparent",
                color: activeTab === tab.id ? "var(--accent-color)" : "var(--text-secondary)",
                fontWeight: "bold",
                cursor: "pointer",
                fontSize: "0.95rem",
                transition: "all 0.15s ease"
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Left Content Area */}
        <div style={{
          flex: 1,
          overflowY: "auto",
          padding: "30px",
          display: "grid",
          gridTemplateColumns: activeTab === "logs" || activeTab === "settings" || activeTab === "shifts" || activeTab === "financials" || activeTab === "reports" ? "1fr" : "1fr 1fr",
          gap: "30px"
        }}>
          
          {/* TAB: PRODUCTS */}
          {activeTab === "products" && (
            <>
              {/* Add Product */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", height: "fit-content" }}>
                <h3 style={{ fontWeight: "bold", margin: "0 0 10px 0", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>{editProdId ? "تعديل المنتج" : "إضافة منتج جديد"}</h3>

                <form onSubmit={handleAddProductSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم المنتج:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder="مثال: ليمون نعناع..."
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>سعر البيع (ج.م):</label>
                    <input
                      type="number"
                      step="0.01"
                      className="search-input"
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value)}
                      placeholder="0.00"
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>أقل سعر مسموح بعد الخصم (اختياري):</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="search-input"
                      value={prodMinPrice}
                      onChange={(e) => setProdMinPrice(e.target.value)}
                      placeholder="0 = بدون حد (يُمنع أي خصم ينزل بسعر الوحدة تحت هذا الرقم)"
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>القسم التابع له:</label>
                      <select
                        value={prodCategory}
                        onChange={(e) => setProdCategory(e.target.value)}
                        style={{
                          padding: "8px 12px",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border-color)",
                          backgroundColor: "var(--bg-tertiary)",
                          color: "var(--text-primary)",
                          fontSize: "0.9rem"
                        }}
                      >
                        <option value="">اختر القسم...</option>
                        {categories.filter(c => c.id !== "all").map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اللون التعريفي للمنتج:</label>
                    <input
                      type="color"
                      value={prodColor}
                      onChange={(e) => setProdColor(e.target.value)}
                      style={{
                        width: "100%",
                        height: "38px",
                        padding: "2px",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--border-color)",
                        backgroundColor: "var(--bg-tertiary)",
                        cursor: "pointer"
                      }}
                    />
                  </div>

                  <div style={{ borderTop: "1px dashed var(--border-color)", paddingTop: "12px", marginTop: "5px" }}>
                    <h5 style={{ fontWeight: "bold", marginBottom: "8px", fontSize: "0.85rem" }}>وصفة تحضير المنتج (المكونات) <span style={{ color: "var(--text-secondary)", fontWeight: "normal" }}>(اختياري)</span>:</h5>
                    <select
                      onChange={(e) => {
                        if (e.target.value) {
                          handleAddRecipeIngredient(e.target.value);
                          e.target.value = "";
                        }
                      }}
                      style={{
                        width: "100%",
                        padding: "8px",
                        borderRadius: "4px",
                        border: "1px solid var(--border-color)",
                        backgroundColor: "var(--bg-tertiary)",
                        color: "var(--text-primary)",
                        fontSize: "0.85rem",
                        marginBottom: "10px"
                      }}
                    >
                      <option value="">+ إضافة مادة خام للوصفة...</option>
                      {ingredients
                        .filter((ing) => !prodRecipe.some((item) => item.ingredientId === ing.id))
                        .map((ing) => (
                          <option key={ing.id} value={ing.id}>
                            {ing.name} ({ing.unitType === "weight" ? "جرام" : ing.unitType === "liquid" ? "مل" : ing.unitLabel})
                          </option>
                        ))}
                    </select>

                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {prodRecipe.map((recipeItem) => {
                        const ing = ingredients.find((i) => i.id === recipeItem.ingredientId);
                        if (!ing) return null;
                        return (
                          <div
                            key={recipeItem.ingredientId}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              backgroundColor: "var(--bg-tertiary)",
                              padding: "6px 10px",
                              borderRadius: "4px",
                              border: "1px solid var(--border-color)",
                              fontSize: "0.85rem"
                            }}
                          >
                            <span>{ing.name}:</span>
                            <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                              <input
                                type="number"
                                step="0.1"
                                placeholder="الكمية"
                                value={recipeItem.quantity || ""}
                                onChange={(e) =>
                                  handleUpdateRecipeQuantity(
                                    recipeItem.ingredientId,
                                    parseFloat(e.target.value) || 0
                                  )
                                }
                                style={{
                                  width: "60px",
                                  padding: "4px",
                                  borderRadius: "4px",
                                  border: "1px solid var(--border-color)",
                                  backgroundColor: "var(--bg-secondary)",
                                  color: "var(--text-primary)",
                                  textAlign: "center"
                                }}
                              />
                              <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                                {ing.unitType === "weight" ? "جرام" : ing.unitType === "liquid" ? "مل" : ing.unitLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveRecipeIngredient(recipeItem.ingredientId)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  color: "var(--danger-color)",
                                  cursor: "pointer",
                                  fontSize: "1.1rem",
                                  lineHeight: 1
                                }}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                    <button type="submit" className="btn-primary" style={{ flex: 1, padding: "10px" }}>
                      {editProdId ? "حفظ التعديلات" : "حفظ المنتج"}
                    </button>
                    {editProdId && (
                      <button type="button" className="btn-secondary" style={{ padding: "10px 16px" }} onClick={resetProductForm}>
                        إلغاء
                      </button>
                    )}
                  </div>
                </form>
              </div>

              {/* Products List */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>المنتجات الحالية</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto", maxHeight: "65vh" }}>
                  {products.map((prod) => {
                    const cName = categories.find(c => c.id === prod.category)?.name || "بدون تصنيف";
                    return (
                      <div
                        key={prod.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          backgroundColor: "var(--bg-secondary)",
                          padding: "12px 15px",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border-color)"
                        }}
                      >
                        <div>
                          <strong style={{ display: "block", fontSize: "0.95rem" }}>{prod.name}</strong>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                            القسم: {cName} | السعر: {prod.price.toFixed(2)} ج.م
                            {prod.minPrice ? ` | أقل سعر: ${prod.minPrice.toFixed(2)} ج.م` : ""}
                          </span>
                        </div>

                        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                        <button
                          onClick={() => startEditProduct(prod)}
                          style={{
                            background: "none",
                            border: "none",
                            color: "var(--accent-color)",
                            cursor: "pointer",
                            fontSize: "0.85rem",
                            fontWeight: "bold"
                          }}
                        >
                          تعديل
                        </button>
                        <button
                          onClick={() => {
                            Swal.fire({
                              title: "هل أنت متأكد؟",
                              text: `هل أنت متأكد من حذف منتج "${prod.name}" نهائياً؟`,
                              icon: "warning",
                              showCancelButton: true,
                              confirmButtonColor: "#ef4444",
                              cancelButtonColor: "#6b7280",
                              confirmButtonText: "نعم، احذف المنتج",
                              cancelButtonText: "إلغاء",
                            }).then((result) => {
                              if (result.isConfirmed) {
                                if (editProdId === prod.id) resetProductForm();
                                onDeleteProduct(prod.id);
                                toast.success("تم حذف المنتج بنجاح!");
                              }
                            });
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            color: "var(--danger-color)",
                            cursor: "pointer",
                            fontSize: "0.85rem",
                            fontWeight: "bold"
                          }}
                        >
                          حذف
                        </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* TAB: CATEGORIES */}
          {activeTab === "categories" && (
            <>
              {/* Add Category */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", height: "fit-content" }}>
                <h3 style={{ fontWeight: "bold", margin: "0 0 10px 0", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>إضافة قسم جديد</h3>
                
                <form onSubmit={handleAddCategorySubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم القسم:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder="مثال: عصائر طازجة، طواجن..."
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>وجهة التحضير (تُطبع بونات هذا القسم على):</label>
                    <select
                      value={catDestination}
                      onChange={(e) => setCatDestination(e.target.value as "bar" | "kitchen")}
                      style={{ padding: "8px 12px", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                    >
                      <option value="kitchen">المطبخ 🍳</option>
                      <option value="bar">البار ☕</option>
                    </select>
                  </div>

                  <button type="submit" className="btn-primary" style={{ width: "100%", padding: "10px" }}>
                    حفظ القسم الجديد
                  </button>
                </form>
              </div>

              {/* Categories list */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>الأقسام الحالية</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto", maxHeight: "65vh" }}>
                  {categories.map((cat) => (
                    <div
                      key={cat.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        backgroundColor: "var(--bg-secondary)",
                        padding: "12px 15px",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--border-color)"
                      }}
                    >
                      {editCatId === cat.id ? (
                        <input
                          type="text"
                          value={editCatName}
                          onChange={(e) => setEditCatName(e.target.value)}
                          style={{ flex: 1, marginLeft: "10px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                        />
                      ) : (
                        <span>{cat.name}</span>
                      )}

                      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                      {cat.id !== "all" && editCatId === cat.id && (
                        <>
                          <button
                            onClick={() => saveEditCategory(cat)}
                            style={{ background: "none", border: "none", color: "var(--success-color)", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}
                          >
                            حفظ
                          </button>
                          <button
                            onClick={() => setEditCatId(null)}
                            style={{ background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}
                          >
                            إلغاء
                          </button>
                        </>
                      )}
                      {cat.id !== "all" && editCatId !== cat.id && (
                        <button
                          onClick={() => startEditCategory(cat)}
                          style={{ background: "none", border: "none", color: "var(--accent-color)", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}
                        >
                          تعديل
                        </button>
                      )}
                      {cat.id !== "all" && (
                        <select
                          value={cat.destination || "kitchen"}
                          onChange={(e) => handleChangeCategoryDestination(cat, e.target.value as "bar" | "kitchen")}
                          style={{ padding: "5px 8px", borderRadius: "6px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)", fontSize: "0.8rem" }}
                          title="وجهة التحضير"
                        >
                          <option value="kitchen">المطبخ</option>
                          <option value="bar">البار</option>
                        </select>
                      )}
                      {cat.id !== "all" && (
                        <button
                          onClick={() => {
                            Swal.fire({
                              title: "هل أنت متأكد؟",
                              text: `هل أنت متأكد من حذف قسم "${cat.name}"؟ (لا يمكن الحذف إذا كان يحتوي على منتجات).`,
                              icon: "warning",
                              showCancelButton: true,
                              confirmButtonColor: "#ef4444",
                              cancelButtonColor: "#6b7280",
                              confirmButtonText: "نعم، احذف القسم",
                              cancelButtonText: "إلغاء",
                            }).then((result) => {
                              if (result.isConfirmed) {
                                onDeleteCategory(cat.id);
                              }
                            });
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            color: "var(--danger-color)",
                            cursor: "pointer",
                            fontSize: "0.85rem",
                            fontWeight: "bold"
                          }}
                        >
                          حذف
                        </button>
                      )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB: INGREDIENTS */}
          {activeTab === "ingredients" && (
            <>
              {/* Add Ingredient */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", height: "fit-content" }}>
                <h3 style={{ fontWeight: "bold", margin: "0 0 10px 0", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>إضافة خامة جديدة</h3>
                
                <form onSubmit={handleAddIngredientSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم المادة الخام:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={ingName}
                      onChange={(e) => setIngName(e.target.value)}
                      placeholder="مثال: نعناع طازج، قهوة تركي..."
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>فئة القياس:</label>
                      <select
                        value={ingUnitType}
                        onChange={(e) => handleUnitTypeChange(e.target.value as UnitType)}
                        style={{
                          padding: "8px 12px",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border-color)",
                          backgroundColor: "var(--bg-tertiary)",
                          color: "var(--text-primary)"
                        }}
                      >
                        <option value="weight">أوزان (جرام / كجم)</option>
                        <option value="liquid">سوائل (مل / لتر)</option>
                        <option value="discrete">قطع وعبوات (حبة، علبة...)</option>
                      </select>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم وحدة القياس:</label>
                      {ingUnitType === "weight" && (
                        <select
                          value={ingUnitLabel}
                          onChange={(e) => setIngUnitLabel(e.target.value)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: "var(--radius-md)",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-tertiary)",
                            color: "var(--text-primary)"
                          }}
                        >
                          <option value="جرام">جرام</option>
                          <option value="كجم">كيلو جرام (كجم)</option>
                        </select>
                      )}

                      {ingUnitType === "liquid" && (
                        <select
                          value={ingUnitLabel}
                          onChange={(e) => setIngUnitLabel(e.target.value)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: "var(--radius-md)",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-tertiary)",
                            color: "var(--text-primary)"
                          }}
                        >
                          <option value="مل">مليليتر (مل)</option>
                          <option value="لتر">لتر</option>
                        </select>
                      )}

                      {ingUnitType === "discrete" && (
                        <select
                          value={ingUnitLabel}
                          onChange={(e) => setIngUnitLabel(e.target.value)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: "var(--radius-md)",
                            border: "1px solid var(--border-color)",
                            backgroundColor: "var(--bg-tertiary)",
                            color: "var(--text-primary)"
                          }}
                        >
                          <option value="حبة">حبة (قطعة)</option>
                          <option value="علبة">علبة</option>
                          <option value="كيس">كيس</option>
                          <option value="باكو">باكو</option>
                          <option value="زجاجة">زجاجة</option>
                        </select>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>الكمية الافتتاحية:</label>
                      <input
                        type="number"
                        step="0.01"
                        className="search-input"
                        value={ingInitialStock}
                        onChange={(e) => setIngInitialStock(e.target.value)}
                        placeholder="0.00"
                        style={{ padding: "8px 12px" }}
                      />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>حد الأمان (التنبيه):</label>
                      <input
                        type="number"
                        step="0.01"
                        className="search-input"
                        value={ingMinAlert}
                        onChange={(e) => setIngMinAlert(e.target.value)}
                        placeholder="0.00"
                        style={{ padding: "8px 12px" }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                      التكلفة لكل 1 {costUnit(ingUnitType, ingUnitLabel).label} (ج.م) <span style={{ fontWeight: "normal" }}>(اختياري)</span>:
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className="search-input"
                      value={ingCost}
                      onChange={(e) => setIngCost(e.target.value)}
                      placeholder="0.00"
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <button type="submit" className="btn-primary" style={{ width: "100%", padding: "10px" }}>
                    حفظ الخامة الجديدة
                  </button>
                </form>
              </div>

              {/* Ingredients list */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>الخامات المتوفرة حالياً</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", overflowY: "auto", maxHeight: "65vh" }}>
                  {ingredients.map((ing) => (
                    <div
                      key={ing.id}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                        backgroundColor: "var(--bg-secondary)",
                        padding: "15px",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--border-color)"
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div>
                          <strong style={{ display: "block", fontSize: "0.95rem" }}>{ing.name}</strong>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                            الرصيد الحالي: <span style={{ fontWeight: "bold", color: ing.stock <= ing.minStockAlert ? "var(--danger-color)" : "var(--text-primary)" }}>
                              {formatStock(ing.stock, ing.unitType, ing.unitLabel)}
                            </span>
                            {formatPackages(ing) && <span> ({formatPackages(ing)})</span>}
                          </span>
                          <span style={{ display: "block", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                            التكلفة:{" "}
                            {ing.costPerUnit ? (
                              <b style={{ color: "var(--text-primary)" }}>
                                {+(ing.costPerUnit * costUnit(ing.unitType, ing.unitLabel).factor).toFixed(2)} ج.م / {costUnit(ing.unitType, ing.unitLabel).label}
                                {!!ing.packageSize && ` — ${+(ing.costPerUnit * ing.packageSize).toFixed(2)} ج.م / ${ing.packageLabel || "عبوة"}`}
                              </b>
                            ) : (
                              <span style={{ color: "#f59e0b" }}>غير محددة</span>
                            )}
                          </span>
                          {!!ing.packageSize && (
                            <span style={{ display: "block", fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                              العبوة: 1 {ing.packageLabel || "عبوة"} = {ing.packageSize} {ing.unitLabel}
                            </span>
                          )}
                        </div>
                        
                        <div style={{ display: "flex", gap: "12px" }}>
                          <button
                            onClick={() => handleStartRestock(ing)}
                            style={{
                              background: "none",
                              border: "none",
                              color: "var(--accent-color)",
                              cursor: "pointer",
                              fontSize: "0.85rem",
                              fontWeight: "bold"
                            }}
                          >
                            تزويد
                          </button>
                          <button
                            onClick={() => handleStartRestock(ing, "set")}
                            style={{
                              background: "none",
                              border: "none",
                              color: "var(--text-primary)",
                              cursor: "pointer",
                              fontSize: "0.85rem",
                              fontWeight: "bold"
                            }}
                          >
                            تعديل الرصيد
                          </button>
                          <button
                            onClick={() => handleEditCost(ing)}
                            style={{
                              background: "none",
                              border: "none",
                              color: "var(--text-primary)",
                              cursor: "pointer",
                              fontSize: "0.85rem",
                              fontWeight: "bold"
                            }}
                          >
                            التكلفة
                          </button>
                          <button
                            onClick={() => handleChangeUnit(ing)}
                            style={{
                              background: "none",
                              border: "none",
                              color: "var(--text-primary)",
                              cursor: "pointer",
                              fontSize: "0.85rem",
                              fontWeight: "bold"
                            }}
                          >
                            الوحدة
                          </button>
                          <button
                            onClick={() => handleEditPackage(ing)}
                            style={{
                              background: "none",
                              border: "none",
                              color: "var(--text-primary)",
                              cursor: "pointer",
                              fontSize: "0.85rem",
                              fontWeight: "bold"
                            }}
                          >
                            العبوة
                          </button>
                          <button
                            onClick={() => handleResetStock(ing)}
                            style={{
                              background: "none",
                              border: "none",
                              color: "#f59e0b",
                              cursor: "pointer",
                              fontSize: "0.85rem",
                              fontWeight: "bold"
                            }}
                          >
                            تصفير
                          </button>
                          <button
                            onClick={() => {
                              Swal.fire({
                                title: "هل أنت متأكد؟",
                                text: `هل أنت متأكد من حذف خامة "${ing.name}" نهائياً من المخزن؟`,
                                icon: "warning",
                                showCancelButton: true,
                                confirmButtonColor: "#ef4444",
                                cancelButtonColor: "#6b7280",
                                confirmButtonText: "نعم، احذف الخامة",
                                cancelButtonText: "إلغاء",
                              }).then((result) => {
                                if (result.isConfirmed) {
                                  onDeleteIngredient(ing.id);
                                }
                              });
                            }}
                            style={{
                              background: "none",
                              border: "none",
                              color: "var(--danger-color)",
                              cursor: "pointer",
                              fontSize: "0.85rem",
                              fontWeight: "bold"
                            }}
                          >
                            حذف
                          </button>
                        </div>
                      </div>

                      {restockIngId === ing.id && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            paddingTop: "10px",
                            borderTop: "1px dashed var(--border-color)",
                            marginTop: "5px"
                          }}
                        >
                          <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                            {restockMode === "set" ? "الرصيد الجديد:" : "إضافة:"}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="الكمية"
                            value={restockAmount}
                            onChange={(e) => setRestockAmount(e.target.value)}
                            style={{
                              width: "80px",
                              padding: "4px 8px",
                              borderRadius: "4px",
                              border: "1px solid var(--border-color)",
                              backgroundColor: "var(--bg-tertiary)",
                              color: "var(--text-primary)",
                              fontSize: "0.85rem"
                            }}
                          />

                          {ing.unitType === "weight" && (
                            <select
                              value={restockUnit}
                              onChange={(e) => setRestockUnit(e.target.value)}
                              style={{
                                padding: "4px 8px",
                                borderRadius: "4px",
                                border: "1px solid var(--border-color)",
                                backgroundColor: "var(--bg-tertiary)",
                                color: "var(--text-primary)",
                                fontSize: "0.85rem"
                              }}
                            >
                              <option value="جرام">جرام</option>
                              <option value="كجم">كجم</option>
                              {!!ing.packageSize && <option value={PKG_UNIT}>{ing.packageLabel || "عبوة"}</option>}
                            </select>
                          )}

                          {ing.unitType === "liquid" && (
                            <select
                              value={restockUnit}
                              onChange={(e) => setRestockUnit(e.target.value)}
                              style={{
                                padding: "4px 8px",
                                borderRadius: "4px",
                                border: "1px solid var(--border-color)",
                                backgroundColor: "var(--bg-tertiary)",
                                color: "var(--text-primary)",
                                fontSize: "0.85rem"
                              }}
                            >
                              <option value="مل">مل</option>
                              <option value="لتر">لتر</option>
                              {!!ing.packageSize && <option value={PKG_UNIT}>{ing.packageLabel || "عبوة"}</option>}
                            </select>
                          )}

                          {ing.unitType === "discrete" && (ing.packageSize ? (
                            <select
                              value={restockUnit}
                              onChange={(e) => setRestockUnit(e.target.value)}
                              style={{
                                padding: "4px 8px",
                                borderRadius: "4px",
                                border: "1px solid var(--border-color)",
                                backgroundColor: "var(--bg-tertiary)",
                                color: "var(--text-primary)",
                                fontSize: "0.85rem"
                              }}
                            >
                              <option value={ing.unitLabel}>{ing.unitLabel}</option>
                              <option value={PKG_UNIT}>{ing.packageLabel || "عبوة"}</option>
                            </select>
                          ) : (
                            <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                              {ing.unitLabel}
                            </span>
                          ))}

                          <button
                            onClick={() => handleRestockSubmit(ing)}
                            className="btn-primary"
                            style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                          >
                            تأكيد
                          </button>
                          <button
                            onClick={() => setRestockIngId(null)}
                            className="btn-secondary"
                            style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                          >
                            إلغاء
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB: TABLES */}
          {activeTab === "tables" && (
            <>
              {/* Add forms (table + room) */}
              <div style={{ display: "flex", flexDirection: "column", gap: "20px", height: "fit-content" }}>
                {/* Add Table */}
                <div style={{ display: "flex", flexDirection: "column", gap: "12px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)" }}>
                  <h3 style={{ fontWeight: "bold", margin: "0 0 5px 0", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>إضافة طاولة</h3>
                  <form onSubmit={handleAddTableSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم / رقم الطاولة:</label>
                      <input
                        type="text"
                        className="search-input"
                        value={tableNameInput}
                        onChange={(e) => setTableNameInput(e.target.value)}
                        placeholder="مثال: طاولة 5، صالة VIP..."
                        style={{ padding: "8px 12px" }}
                      />
                    </div>
                    <button type="submit" className="btn-primary" style={{ width: "100%", padding: "10px" }}>
                      حفظ الطاولة
                    </button>
                  </form>
                </div>

                {/* Add Room */}
                <div style={{ display: "flex", flexDirection: "column", gap: "12px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid #7e22ce" }}>
                  <h3 style={{ fontWeight: "bold", margin: "0 0 5px 0", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>إضافة غرفة بلايستيشن</h3>
                  <form onSubmit={handleAddRoomSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم الغرفة:</label>
                      <input
                        type="text"
                        className="search-input"
                        value={roomNameInput}
                        onChange={(e) => setRoomNameInput(e.target.value)}
                        placeholder="مثال: بلايستيشن 5، غرفة VIP..."
                        style={{ padding: "8px 12px" }}
                      />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>سعر الساعة (ج.م):</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="search-input"
                        value={roomRateInput}
                        onChange={(e) => setRoomRateInput(e.target.value)}
                        placeholder="مثال: 30"
                        style={{ padding: "8px 12px" }}
                      />
                    </div>
                    <button type="submit" className="btn-primary" style={{ width: "100%", padding: "10px", backgroundColor: "#7e22ce" }}>
                      حفظ الغرفة
                    </button>
                  </form>
                </div>
              </div>

              {/* Spaces list (tables + rooms) */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>الطاولات والغرف الحالية</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto", maxHeight: "72vh" }}>
                  {spaces.map((sp, spIndex) => {
                    const isRoom = sp.type === "ps_room";
                    const editing = editSpaceId === sp.id;
                    return (
                      <div
                        key={sp.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                          backgroundColor: "var(--bg-secondary)",
                          padding: "12px 15px",
                          borderRadius: "var(--radius-md)",
                          border: `1px solid ${isRoom ? "#7e22ce" : "var(--border-color)"}`,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <strong style={{ display: "block" }}>{sp.name}</strong>
                            <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                              {isRoom ? `غرفة بلايستيشن • ${(sp.hourly_rate || 0).toFixed(2)} ج.م/ساعة` : "طاولة"}
                            </span>
                          </div>
                          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                            <button
                              onClick={() => moveSpace(spIndex, -1)}
                              disabled={spIndex === 0}
                              title="تحريك لأعلى"
                              style={{ background: "none", border: "none", color: spIndex === 0 ? "var(--border-color)" : "var(--text-secondary)", cursor: spIndex === 0 ? "default" : "pointer", fontSize: "1.05rem", fontWeight: "bold", padding: 0 }}
                            >
                              ▲
                            </button>
                            <button
                              onClick={() => moveSpace(spIndex, 1)}
                              disabled={spIndex === spaces.length - 1}
                              title="تحريك لأسفل"
                              style={{ background: "none", border: "none", color: spIndex === spaces.length - 1 ? "var(--border-color)" : "var(--text-secondary)", cursor: spIndex === spaces.length - 1 ? "default" : "pointer", fontSize: "1.05rem", fontWeight: "bold", padding: 0 }}
                            >
                              ▼
                            </button>
                            <button
                              onClick={() => (editing ? setEditSpaceId(null) : startEditSpace(sp))}
                              style={{ background: "none", border: "none", color: "var(--accent-color)", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}
                            >
                              {editing ? "إلغاء" : "تعديل"}
                            </button>
                            <button
                              onClick={() => {
                                Swal.fire({
                                  title: "هل أنت متأكد؟",
                                  text: `حذف "${sp.name}" نهائياً؟`,
                                  icon: "warning",
                                  showCancelButton: true,
                                  confirmButtonColor: "#ef4444",
                                  cancelButtonColor: "#6b7280",
                                  confirmButtonText: "نعم، احذف",
                                  cancelButtonText: "إلغاء",
                                }).then((result) => {
                                  if (result.isConfirmed) {
                                    onDeleteSpace(sp.id);
                                    toast.success("تم الحذف بنجاح!");
                                  }
                                });
                              }}
                              style={{ background: "none", border: "none", color: "var(--danger-color)", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}
                            >
                              حذف
                            </button>
                          </div>
                        </div>

                        {editing && (
                          <div style={{ display: "flex", gap: "8px", alignItems: "center", paddingTop: "8px", borderTop: "1px dashed var(--border-color)", flexWrap: "wrap" }}>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              placeholder="الاسم"
                              style={{ flex: 1, minWidth: "120px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                            />
                            {isRoom && (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editRate}
                                onChange={(e) => setEditRate(e.target.value)}
                                placeholder="سعر الساعة"
                                style={{ width: "110px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                              />
                            )}
                            <button className="btn-primary" style={{ padding: "6px 14px", fontSize: "0.8rem" }} onClick={() => saveEditSpace(sp)}>
                              حفظ
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {spaces.length === 0 && (
                    <span style={{ color: "var(--text-secondary)" }}>لا توجد طاولات أو غرف بعد.</span>
                  )}
                </div>
              </div>
            </>
          )}

          {/* TAB: CASHIERS */}
          {activeTab === "cashiers" && (
            <>
              {/* Add Cashier */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", height: "fit-content" }}>
                <h3 style={{ fontWeight: "bold", margin: "0 0 10px 0", borderBottom: "1px solid var(--border-color)", paddingBottom: "10px" }}>إضافة كاشير جديد</h3>
                
                <form onSubmit={handleAddCashierSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم المستخدم للدخول:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={cashierUser}
                      onChange={(e) => setCashierUser(e.target.value)}
                      placeholder="مثال: ahmed..."
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>الاسم الكامل:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={cashierNameInput}
                      onChange={(e) => setCashierNameInput(e.target.value)}
                      placeholder="مثال: أحمد علي..."
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>كلمة المرور:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={cashierPass}
                      onChange={(e) => setCashierPass(e.target.value)}
                      placeholder="أدخل الباسوورد..."
                      style={{ padding: "8px 12px" }}
                    />
                  </div>

                  <button type="submit" className="btn-primary" style={{ width: "100%", padding: "10px" }}>
                    حفظ حساب الكاشير
                  </button>
                </form>
              </div>

              {/* Cashiers list */}
              <div style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>الكاشيرية الحاليين</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto", maxHeight: "65vh" }}>
                  {cashiers.map((cash) => {
                    const editing = editCashierUser === cash.username;
                    return (
                    <div
                      key={cash.username}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                        backgroundColor: "var(--bg-secondary)",
                        padding: "12px 15px",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--border-color)"
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div>
                          <strong style={{ display: "block", fontSize: "0.95rem" }}>{cash.name}</strong>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
                            اسم المستخدم: {cash.username} | الرمز: {cash.password}
                          </span>
                        </div>

                        <div style={{ display: "flex", gap: "12px" }}>
                          <button
                            onClick={() => (editing ? setEditCashierUser(null) : startEditCashier(cash))}
                            style={{ background: "none", border: "none", color: "var(--accent-color)", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}
                          >
                            {editing ? "إلغاء" : "تعديل"}
                          </button>
                          <button
                            onClick={() => {
                              Swal.fire({
                                title: "هل أنت متأكد؟",
                                text: `هل أنت متأكد من حذف حساب الكاشير "${cash.name}"؟`,
                                icon: "warning",
                                showCancelButton: true,
                                confirmButtonColor: "#ef4444",
                                cancelButtonColor: "#6b7280",
                                confirmButtonText: "نعم، احذف الحساب",
                                cancelButtonText: "إلغاء",
                              }).then((result) => {
                                if (result.isConfirmed) {
                                  onDeleteCashier(cash.username);
                                }
                              });
                            }}
                            style={{ background: "none", border: "none", color: "var(--danger-color)", cursor: "pointer", fontSize: "0.85rem", fontWeight: "bold" }}
                          >
                            حذف
                          </button>
                        </div>
                      </div>

                      {editing && (
                        <div style={{ display: "flex", gap: "8px", alignItems: "center", paddingTop: "8px", borderTop: "1px dashed var(--border-color)", flexWrap: "wrap" }}>
                          <input
                            type="text"
                            value={editCashierName}
                            onChange={(e) => setEditCashierName(e.target.value)}
                            placeholder="الاسم الكامل"
                            style={{ flex: 1, minWidth: "120px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                          />
                          <input
                            type="text"
                            value={editCashierPass}
                            onChange={(e) => setEditCashierPass(e.target.value)}
                            placeholder="كلمة المرور"
                            style={{ width: "140px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--border-color)", backgroundColor: "var(--bg-tertiary)", color: "var(--text-primary)" }}
                          />
                          <button className="btn-primary" style={{ padding: "6px 14px", fontSize: "0.8rem" }} onClick={() => saveEditCashier(cash.username)}>
                            حفظ
                          </button>
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* TAB: AUDIT LOGS */}
          {activeTab === "logs" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", width: "100%", boxSizing: "border-box" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "15px" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>سجل عمليات الحذف والإلغاء من الفواتير</h3>
                {/* Append-only by design: the audit trail cannot be cleared. */}
                <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                  سجل دائم لا يمكن حذفه
                </span>
              </div>

              <div style={{ overflowX: "auto" }}>
                {deletionLogs.length === 0 ? (
                  <div style={{ padding: "40px 0", textAlign: "center", color: "var(--text-secondary)" }}>
                    لا توجد عمليات حذف مسجلة حالياً في النظام.
                  </div>
                ) : (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem", textAlign: "right" }}>
                    <thead>
                      <tr style={{ borderBottom: "2px solid var(--border-color)", color: "var(--text-secondary)" }}>
                        <th style={{ padding: "12px 10px" }}>التوقيت</th>
                        <th style={{ padding: "12px 10px" }}>الكاشير</th>
                        <th style={{ padding: "12px 10px" }}>الطاولة / الطلب</th>
                        <th style={{ padding: "12px 10px" }}>نوع العملية</th>
                        <th style={{ padding: "12px 10px" }}>الصنف</th>
                        <th style={{ padding: "12px 10px" }}>التفاصيل</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deletionLogs.map((log) => (
                        <tr key={log.id} style={{ borderBottom: "1px solid var(--border-color)", transition: "background-color 0.2s" }} onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "var(--bg-tertiary)"} onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "transparent"}>
                          <td style={{ padding: "12px 10px", whiteSpace: "nowrap", direction: "ltr", textAlign: "right" }}>
                            {new Date(log.created_at).toLocaleString("ar-EG")}
                          </td>
                          <td style={{ padding: "12px 10px", fontWeight: "bold" }}>{log.cashier_name}</td>
                          <td style={{ padding: "12px 10px" }}>{log.space_name}</td>
                          <td style={{ padding: "12px 10px" }}>
                            <span style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              fontSize: "0.8rem",
                              fontWeight: "bold",
                              backgroundColor: log.action_type === "تقليل كمية" ? "rgba(245, 158, 11, 0.12)" : "rgba(239, 68, 68, 0.12)",
                              color: log.action_type === "تقليل كمية" ? "#f59e0b" : "var(--danger-color)"
                            }}>
                              {log.action_type}
                            </span>
                          </td>
                          <td style={{ padding: "12px 10px", fontWeight: "bold" }}>{log.product_name}</td>
                          <td style={{ padding: "12px 10px", color: "var(--text-secondary)" }}>{log.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB: SHIFTS */}
          {activeTab === "shifts" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", width: "100%", boxSizing: "border-box" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-color)", paddingBottom: "15px" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>سجل الورديات المقفلة وعمليات الجرد</h3>
                {/* Permanent record: shift history cannot be cleared. */}
                <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>
                  سجل دائم لا يمكن حذفه
                </span>
              </div>

              <div style={{ overflowX: "auto" }}>
                {shiftHistoryLogs.length === 0 ? (
                  <div style={{ padding: "40px 0", textAlign: "center", color: "var(--text-secondary)" }}>
                    لا توجد ورديات مغلقة مسجلة حالياً في النظام.
                  </div>
                ) : (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem", textAlign: "right" }}>
                    <thead>
                      <tr style={{ borderBottom: "2px solid var(--border-color)", color: "var(--text-secondary)" }}>
                        <th style={{ padding: "12px 10px" }}>رقم الوردية</th>
                        <th style={{ padding: "12px 10px" }}>فتح بواسطة</th>
                        <th style={{ padding: "12px 10px" }}>توقيت الفتح</th>
                        <th style={{ padding: "12px 10px" }}>توقيت القفل</th>
                        <th style={{ padding: "12px 10px" }}>العهدة الافتتاحية</th>
                        <th style={{ padding: "12px 10px" }}>مبيعات كاش</th>
                        <th style={{ padding: "12px 10px" }}>مبيعات فيزا</th>
                        <th style={{ padding: "12px 10px" }}>المصروفات</th>
                        <th style={{ padding: "12px 10px" }}>المتوقع بالدرج</th>
                        <th style={{ padding: "12px 10px" }}>الفعلي بالدرج</th>
                        <th style={{ padding: "12px 10px" }}>العجز / الزيادة</th>
                        <th style={{ padding: "12px 10px" }}>طباعة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shiftHistoryLogs.map((sh) => {
                        const totalExp = sh.totalExpenses || 0;
                        const cap = sh.captainTakeaway || 0;
                        const expected = sh.openingCash + sh.totalSalesCash + cap - totalExp;
                        const diff = sh.difference !== undefined ? sh.difference : ((sh.actualCash || 0) - expected);
                        return (
                          <tr key={sh.id} style={{ borderBottom: "1px solid var(--border-color)", transition: "background-color 0.2s" }} onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "var(--bg-tertiary)"} onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "transparent"}>
                            <td style={{ padding: "12px 10px", fontWeight: "bold" }}>{sh.seq ?? sh.id.replace("shift_", "")}</td>
                            <td style={{ padding: "12px 10px" }}>{sh.openedByName}</td>
                            <td style={{ padding: "12px 10px", direction: "ltr", textAlign: "right" }}>{sh.openedAt}</td>
                            <td style={{ padding: "12px 10px", direction: "ltr", textAlign: "right" }}>{sh.closedAt || "غير محدد"}</td>
                            <td style={{ padding: "12px 10px" }}>{sh.openingCash.toFixed(2)} ج.م</td>
                            <td style={{ padding: "12px 10px" }} title={cap > 0 ? `كاشير ${sh.totalSalesCash.toFixed(2)} + كابتن ${cap.toFixed(2)}` : undefined}>
                              {(sh.totalSalesCash + cap).toFixed(2)} ج.م{cap > 0 ? " *" : ""}
                            </td>
                            <td style={{ padding: "12px 10px" }}>{sh.totalSalesCard.toFixed(2)} ج.م</td>
                            <td style={{ padding: "12px 10px", color: "var(--danger-color)" }}>{totalExp.toFixed(2)} ج.م</td>
                            <td style={{ padding: "12px 10px", fontWeight: "bold" }}>{expected.toFixed(2)} ج.م</td>
                            <td style={{ padding: "12px 10px", fontWeight: "bold" }}>{sh.actualCash !== undefined ? `${sh.actualCash.toFixed(2)} ج.م` : "غير مدخل"}</td>
                            <td style={{ padding: "12px 10px" }}>
                              {sh.actualCash === undefined ? (
                                <span style={{ color: "var(--text-muted)" }}>غير متوفر</span>
                              ) : diff === 0 ? (
                                <span style={{ color: "var(--success-color)", fontWeight: "bold" }}>متطابق (0.00)</span>
                              ) : diff < 0 ? (
                                <span style={{ color: "var(--danger-color)", fontWeight: "bold" }}>عجز ({diff.toFixed(2)} ج.م)</span>
                              ) : (
                                <span style={{ color: "#34d399", fontWeight: "bold" }}>زيادة (+{diff.toFixed(2)} ج.م)</span>
                              )}
                            </td>
                            <td style={{ padding: "12px 10px" }}>
                              <button
                                className="btn-secondary"
                                style={{ padding: "5px 12px", fontSize: "0.78rem", whiteSpace: "nowrap" }}
                                onClick={() => handleReprintShift(sh)}
                              >
                                إعادة طباعة
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB: GENERAL SETTINGS */}
          {activeTab === "settings" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px", backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", width: "100%", maxWidth: "600px", margin: "0 auto", boxSizing: "border-box" }}>
              <h3 style={{ fontWeight: "bold", margin: "0 0 10px 0", borderBottom: "1px solid var(--border-color)", paddingBottom: "15px" }}>الإعدادات العامة للنظام</h3>
              
              <form onSubmit={handleSettingsSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                
                {/* Cafe/Restaurant Name Input */}
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>اسم المطعم / الكافيه:</label>
                  <input
                    type="text"
                    className="search-input"
                    value={adminRestaurantName}
                    onChange={(e) => setAdminRestaurantName(e.target.value)}
                    placeholder="nu"
                    style={{ padding: "10px 14px", width: "100%", boxSizing: "border-box" }}
                  />
                </div>

                {/* Printer Name Input (receipt / cashier) */}
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>طابعة الفواتير / الكاشير (مثال: XP-80):</label>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      className="search-input"
                      value={adminPrinterName}
                      onChange={(e) => setAdminPrinterName(e.target.value)}
                      placeholder="اسم الطابعة كما يظهر في ويندوز"
                      style={{ padding: "10px 14px", flex: 1, boxSizing: "border-box" }}
                    />
                    <button type="button" className="btn-secondary" style={{ whiteSpace: "nowrap", padding: "10px 14px" }} onClick={() => handleTestPrint(adminPrinterName, "الكاشير")}>
                      طباعة تجريبية
                    </button>
                  </div>
                </div>

                {/* Bar + Kitchen printers */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>طابعة البار:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={adminBarPrinter}
                      onChange={(e) => setAdminBarPrinter(e.target.value)}
                      placeholder="اتركها فارغة لاستخدام طابعة الكاشير"
                      style={{ padding: "10px 14px", width: "100%", boxSizing: "border-box" }}
                    />
                    <button type="button" className="btn-secondary" style={{ padding: "8px", fontSize: "0.8rem" }} onClick={() => handleTestPrint(adminBarPrinter, "البار")}>
                      طباعة تجريبية للبار
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>طابعة المطبخ:</label>
                    <input
                      type="text"
                      className="search-input"
                      value={adminKitchenPrinter}
                      onChange={(e) => setAdminKitchenPrinter(e.target.value)}
                      placeholder="اتركها فارغة لاستخدام طابعة الكاشير"
                      style={{ padding: "10px 14px", width: "100%", boxSizing: "border-box" }}
                    />
                    <button type="button" className="btn-secondary" style={{ padding: "8px", fontSize: "0.8rem" }} onClick={() => handleTestPrint(adminKitchenPrinter, "المطبخ")}>
                      طباعة تجريبية للمطبخ
                    </button>
                  </div>
                </div>
                <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", margin: "-4px 0 0" }}>
                  أصناف البار تُطبع على طابعة البار، وأصناف المطبخ على طابعة المطبخ. أي خانة فارغة تستخدم طابعة الكاشير.
                </p>

                {/* Tax toggle */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "10px", borderBottom: "1px solid var(--border-color)" }}>
                  <div>
                    <strong style={{ display: "block", fontSize: "0.95rem" }}>تفعيل حساب الضريبة</strong>
                    <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>عند إيقافها لن يتم إضافة ضريبة القيمة المضافة للفواتير</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={adminTaxEnabled}
                    onChange={(e) => setAdminTaxEnabled(e.target.checked)}
                    style={{ width: "20px", height: "20px", cursor: "pointer" }}
                  />
                </div>

                {/* Tax Rate percentage */}
                {adminTaxEnabled && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>نسبة الضريبة القيمة المضافة (%):</label>
                    <input
                      type="number"
                      step="0.1"
                      className="search-input"
                      value={adminTaxRate}
                      onChange={(e) => setAdminTaxRate(e.target.value)}
                      placeholder="14.0"
                      style={{ padding: "10px 14px", width: "100%", boxSizing: "border-box" }}
                    />
                  </div>
                )}

                {/* PIN protection toggle */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "10px", borderBottom: "1px solid var(--border-color)", marginTop: "10px" }}>
                  <div>
                    <strong style={{ display: "block", fontSize: "0.95rem" }}>تفعيل حماية تعديل الفواتير بالرمز (PIN)</strong>
                    <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>طلب رمز المشرف عند حذف صنف مأكولات/مشروبات أو تقليل كميته</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={adminPinProtectionEnabled}
                    onChange={(e) => setAdminPinProtectionEnabled(e.target.checked)}
                    style={{ width: "20px", height: "20px", cursor: "pointer" }}
                  />
                </div>

                {/* Supervisor PIN input */}
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>رمز مرور المشرف (PIN Code):</label>
                  <input
                    type="text"
                    pattern="\d*"
                    maxLength={8}
                    className="search-input"
                    value={adminSupervisorPin}
                    onChange={(e) => setAdminSupervisorPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="1234"
                    style={{ padding: "10px 14px", width: "100%", boxSizing: "border-box" }}
                  />
                </div>

                <button type="submit" className="btn-primary" style={{ width: "100%", padding: "12px", fontSize: "1rem", marginTop: "10px" }}>
                  حفظ التعديلات العامة
                </button>
              </form>

              {/* Local database backup */}
              <div style={{ borderTop: "1px dashed var(--border-color)", marginTop: "20px", paddingTop: "20px" }}>
                <h4 style={{ margin: "0 0 6px", fontWeight: "bold" }}>النسخ الاحتياطي</h4>
                <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", margin: "0 0 12px" }}>
                  حفظ نسخة كاملة من قاعدة البيانات على الجهاز (تشمل المنتجات، المخزون، الفواتير، الورديات...).
                </p>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ width: "100%", padding: "12px", backgroundColor: "#0ea5e9" }}
                  onClick={handleBackup}
                >
                  إنشاء نسخة احتياطية الآن
                </button>

                {/* Restore / replace the database from a .db file */}
                <div style={{ marginTop: "16px", borderTop: "1px dashed var(--border-color)", paddingTop: "16px" }}>
                  <h4 style={{ margin: "0 0 6px", fontWeight: "bold" }}>استبدال قاعدة البيانات</h4>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", margin: "0 0 12px" }}>
                    استيراد ملف قاعدة بيانات (.db) واستخدامه بدل الحالية. يتم أخذ نسخة احتياطية من الحالية تلقائيًا، وتُطبَّق الجديدة بعد إعادة تشغيل البرنامج.
                  </p>
                  <input
                    ref={restoreFileRef}
                    type="file"
                    accept=".db,application/x-sqlite3,application/vnd.sqlite3,application/octet-stream"
                    style={{ display: "none" }}
                    onChange={handleRestoreFile}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ width: "100%", padding: "12px", backgroundColor: "#7e22ce" }}
                    onClick={() => restoreFileRef.current?.click()}
                  >
                    استيراد قاعدة بيانات جديدة
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: COMPREHENSIVE REPORTS */}
          {activeTab === "reports" && <ReportsPanel />}

          {/* TAB: FINANCIAL REPORTS */}
          {activeTab === "financials" && (() => {
            const allShifts = [...shiftHistoryLogs];

            let totalRevenue = 0;
            let totalExpenses = 0;

            const productStats: Record<string, { name: string, quantity: number, revenue: number }> = {};

            allShifts.forEach(sh => {
              totalRevenue += (sh.totalSalesCash || 0) + (sh.totalSalesCard || 0) + (sh.captainTakeaway || 0);
              totalExpenses += (sh.totalExpenses || 0);

              if (sh.soldItems) {
                sh.soldItems.forEach((item: any) => {
                  const qty = item.quantity || 0;
                  const price = item.price || 0;

                  if (!productStats[item.productId]) {
                    productStats[item.productId] = {
                      name: item.productName || "منتج مجهول",
                      quantity: 0,
                      revenue: 0,
                    };
                  }
                  productStats[item.productId].quantity += qty;
                  productStats[item.productId].revenue += price * qty;
                });
              }
            });

            const topProducts = Object.values(productStats).sort((a, b) => b.quantity - a.quantity);

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "25px", width: "100%" }}>
                <h3 style={{ fontWeight: "bold", margin: 0 }}>التقارير المالية (المبيعات)</h3>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "15px" }}>
                  <div style={{ backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                    <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>إجمالي الإيرادات (المبيعات)</span>
                    <strong style={{ display: "block", fontSize: "1.8rem", color: "var(--success-color)", marginTop: "10px" }}>{totalRevenue.toFixed(2)} ج.م</strong>
                  </div>
                  <div style={{ backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)", textAlign: "center" }}>
                    <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>إجمالي المصروفات والنثريات</span>
                    <strong style={{ display: "block", fontSize: "1.8rem", color: "var(--danger-color)", marginTop: "10px" }}>{totalExpenses.toFixed(2)} - ج.م</strong>
                  </div>
                </div>

                <div style={{ backgroundColor: "var(--bg-secondary)", padding: "20px", borderRadius: "var(--radius-lg)", border: "1px solid var(--border-color)" }}>
                  <h4 style={{ fontWeight: "bold", margin: "0 0 15px 0" }}>الأصناف الأكثر مبيعاً</h4>
                  {topProducts.length === 0 ? (
                    <p style={{ color: "var(--text-secondary)", textAlign: "center", padding: "20px" }}>لا توجد مبيعات مسجلة بعد.</p>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "right", fontSize: "0.9rem" }}>
                        <thead>
                          <tr style={{ borderBottom: "2px solid var(--border-color)", color: "var(--text-secondary)" }}>
                            <th style={{ padding: "10px" }}>اسم الصنف</th>
                            <th style={{ padding: "10px" }}>الكمية المباعة</th>
                            <th style={{ padding: "10px" }}>المبيعات (ج.م)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {topProducts.map((p, idx) => (
                            <tr key={idx} style={{ borderBottom: "1px solid var(--border-color)" }}>
                              <td style={{ padding: "10px", fontWeight: "bold" }}>{p.name}</td>
                              <td style={{ padding: "10px" }}>{p.quantity} حبة</td>
                              <td style={{ padding: "10px" }}>{p.revenue.toFixed(2)} ج.م</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        </div>
      </div>
    </div>
  );
};
