// Thin adapter over the Rust/SQLite backend. It maps between the snake_case
// shapes returned by the Tauri commands (and the LAN server) and the camelCase
// types the React UI already uses, so components don't need to change.

import { invoke } from "@tauri-apps/api/core";
import { Product, Category } from "../data/products";
import { Ingredient, UnitType } from "../data/inventory";

// ---------------------------------------------------------------------------
// Rust-facing shapes
// ---------------------------------------------------------------------------

interface RustRecipeItem {
  raw_material_id: string;
  quantity_required: number;
}

interface RustProduct {
  id: string;
  name: string;
  price: number;
  category_id: string;
  destination: string;
  icon: string;
  color: string;
  min_price: number;
  recipe: RustRecipeItem[];
}

/** Payment methods: cash + the electronic options. */
export type PaymentMethod = "cash" | "visa" | "instapay" | "vodafone_cash";

/** Arabic labels for each payment method (for receipts / reports / UI). */
export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "نقدي",
  visa: "فيزا",
  instapay: "انستا باي",
  vodafone_cash: "فودافون كاش",
  card: "بطاقة", // legacy value from older orders
};

export function paymentMethodLabel(method: string | null | undefined): string {
  if (!method) return "—";
  return PAYMENT_METHOD_LABELS[method] || method;
}

interface RustMaterial {
  id: string;
  name: string;
  unit_type: string;
  unit_label: string;
  current_stock: number;
  cost_per_unit: number;
  min_stock_alert: number;
  package_size: number;
  package_label: string;
}

export interface TableRoom {
  id: string;
  name: string;
  type: "table" | "ps_room";
  hourly_rate: number | null;
  status: "available" | "occupied";
  /** Start of the CURRENT play segment (null while paused). */
  start_time: string | null;
  /** Seconds banked from earlier segments of this session (pauses). */
  accumulated_seconds: number;
  /** Manual display order (assigned on creation, reorderable in Admin). */
  position?: number;
}

/** Total elapsed seconds of a room session: banked time + the running segment. */
export function roomElapsed(space: TableRoom | null | undefined, nowMs: number): number {
  if (!space) return 0;
  const banked = space.accumulated_seconds || 0;
  const running = space.start_time
    ? Math.max(0, Math.floor((nowMs - new Date(space.start_time).getTime()) / 1000))
    : 0;
  return banked + running;
}

/** Room time charge, always rounded UP to a whole pound (never fractions). */
export function roomCharge(seconds: number, hourlyRate: number | null | undefined): number {
  const rate = hourlyRate || 0;
  if (seconds <= 0 || rate <= 0) return 0;
  return Math.ceil((seconds / 3600) * rate);
}

interface RustMenu {
  categories: { id: string; name: string; icon: string; sort_order: number; destination: string }[];
  products: RustProduct[];
  tables: TableRoom[];
}

export interface WasteRow {
  product_name: string;
  quantity: number;
  reason: string;
  cashier: string | null;
  value: number;
  created_at: string;
}

export interface WasteReport {
  total_qty: number;
  total_value: number;
  items: WasteRow[];
}

export interface AppSettings {
  taxEnabled: boolean;
  taxRate: number;
  supervisorPin: string;
  pinProtectionEnabled: boolean;
  restaurantName: string;
  printerName: string;
}

export interface OrderItemInput {
  product_id: string;
  quantity: number;
  notes: string;
}

export interface NewOrderPayload {
  order_type: "dine_in" | "takeaway";
  table_id: string | null;
  items: OrderItemInput[];
  payment_method: string | null;
  cashier: string | null;
  source: "cashier" | "captain";
  paid: boolean;
  room_charge?: number;
  discount_percent?: number;
  shift_id?: string | null;
  customer_id?: string | null;
  paid_amount?: number | null;
}

export interface OrderResult {
  id: string;
  order_number: number;
  order_type: string;
  table_id: string | null;
  items: {
    product_id: string;
    product_name: string;
    quantity: number;
    price: number;
    unit_cost: number;
    destination: string;
    notes: string;
  }[];
  subtotal: number;
  tax: number;
  total: number;
  status: string;
  source: string;
  created_at: string;
  payment_method?: string | null;
  customer_id?: string | null;
  paid_amount: number;
  remaining_amount: number;
  low_stock: string[];
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------

function productFromRust(p: RustProduct): Product {
  return {
    id: p.id,
    name: p.name,
    price: p.price,
    category: p.category_id,
    destination: (p.destination as "bar" | "kitchen") || "kitchen",
    icon: p.icon,
    color: p.color,
    minPrice: p.min_price || 0,
    recipe: p.recipe.map((r) => ({
      ingredientId: r.raw_material_id,
      quantity: r.quantity_required,
    })),
  };
}

function productToRust(p: Product): RustProduct {
  return {
    id: p.id,
    name: p.name,
    price: p.price,
    category_id: p.category,
    destination: p.destination ?? "kitchen",
    icon: p.icon || "",
    color: p.color || "#888888",
    min_price: p.minPrice ?? 0,
    recipe: (p.recipe || []).map((r) => ({
      raw_material_id: r.ingredientId,
      quantity_required: r.quantity,
    })),
  };
}

function materialFromRust(m: RustMaterial): Ingredient {
  return {
    id: m.id,
    name: m.name,
    stock: m.current_stock,
    unitType: m.unit_type as UnitType,
    unitLabel: m.unit_label,
    minStockAlert: m.min_stock_alert,
    costPerUnit: m.cost_per_unit,
    packageSize: m.package_size,
    packageLabel: m.package_label,
  };
}

function materialToRust(i: Ingredient): RustMaterial {
  return {
    id: i.id,
    name: i.name,
    unit_type: i.unitType,
    unit_label: i.unitLabel,
    current_stock: i.stock,
    cost_per_unit: i.costPerUnit ?? 0,
    package_size: i.packageSize ?? 0,
    package_label: i.packageLabel ?? "",
    min_stock_alert: i.minStockAlert,
  };
}

// ---------------------------------------------------------------------------
// Menu / catalog
// ---------------------------------------------------------------------------

export interface LoadedMenu {
  categories: Category[]; // includes the virtual "all" category first
  products: Product[];
  spaces: TableRoom[]; // every table & room
  tables: string[]; // ids of plain dine-in tables (for the table picker)
  rooms: TableRoom[]; // ps_room entries only
}

export async function loadMenu(): Promise<LoadedMenu> {
  const menu = await invoke<RustMenu>("get_menu");
  const categories: Category[] = [
    { id: "all", name: "كل الأصناف", icon: "" },
    ...menu.categories.map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      destination: (c.destination as "bar" | "kitchen") || "kitchen",
    })),
  ];
  return {
    categories,
    products: menu.products.map(productFromRust),
    spaces: menu.tables,
    tables: menu.tables.filter((t) => t.type === "table").map((t) => t.id),
    rooms: menu.tables.filter((t) => t.type === "ps_room"),
  };
}

export async function getRawMaterials(): Promise<Ingredient[]> {
  const mats = await invoke<RustMaterial[]>("get_raw_materials");
  return mats.map(materialFromRust);
}

// ---------------------------------------------------------------------------
// Catalog mutations
// ---------------------------------------------------------------------------

export async function saveCategory(cat: Category): Promise<void> {
  await invoke("save_category", {
    category: {
      id: cat.id,
      name: cat.name,
      icon: cat.icon || "",
      sort_order: 0,
      destination: cat.destination || "kitchen",
    },
  });
}

export async function deleteCategory(id: string): Promise<void> {
  await invoke("delete_category", { id });
}

export async function saveProduct(p: Product): Promise<void> {
  await invoke("save_product", { product: productToRust(p) });
}

export async function deleteProduct(id: string): Promise<void> {
  await invoke("delete_product", { id });
}

export async function saveMaterial(i: Ingredient): Promise<void> {
  await invoke("save_raw_material", { material: materialToRust(i) });
}

export async function deleteMaterial(id: string): Promise<void> {
  await invoke("delete_raw_material", { id });
}

export async function restockMaterial(id: string, amount: number): Promise<void> {
  await invoke("restock_material", { id, amount });
}

/** Overwrite a material's current stock (base unit: g / ml / piece). */
export async function setMaterialStock(id: string, stock: number): Promise<void> {
  await invoke("set_material_stock", { id, stock });
}

/**
 * Change a material's unit. `factor` = new units per ONE old unit
 * (1 bottle = 750 ml → 750); stock, recipes and costs are converted.
 */
export async function changeMaterialUnit(
  id: string,
  unitType: UnitType,
  unitLabel: string,
  factor: number
): Promise<void> {
  await invoke("change_material_unit", { id, unitType, unitLabel, factor });
}

/** Set a material's purchase package (size in lowest unit; 0 clears it). */
export async function setMaterialPackage(id: string, size: number, label: string): Promise<void> {
  await invoke("set_material_package", { id, size, label });
}

/** Set a material's cost per lowest unit (g / ml / piece). */
export async function setMaterialCost(id: string, cost: number): Promise<void> {
  await invoke("set_material_cost", { id, cost });
}

// ---------------------------------------------------------------------------
// Tables & PlayStation rooms
// ---------------------------------------------------------------------------

export async function addTable(name: string): Promise<void> {
  await invoke("save_table", {
    table: { id: name, name, type: "table", hourly_rate: null, status: "available", start_time: null, accumulated_seconds: 0 },
  });
}

/** Add a table with a generated id and a human display name. */
export async function addTableNamed(name: string): Promise<void> {
  await invoke("save_table", {
    table: {
      id: `tbl_${Date.now()}`,
      name,
      type: "table",
      hourly_rate: null,
      status: "available",
      start_time: null,
      accumulated_seconds: 0,
    },
  });
}

/** Add a PlayStation room with a generated id, display name and hourly rate. */
export async function addRoomNamed(name: string, hourlyRate: number): Promise<void> {
  await invoke("save_table", {
    table: {
      id: `room_${Date.now()}`,
      name,
      type: "ps_room",
      hourly_rate: hourlyRate,
      status: "available",
      start_time: null,
      accumulated_seconds: 0,
    },
  });
}

/** Update an existing space's name / hourly rate (does not touch session state). */
export async function updateSpace(space: TableRoom): Promise<void> {
  await invoke("save_table", { table: space });
}

export async function deleteTable(id: string): Promise<void> {
  await invoke("delete_table", { id });
}

/** Persist a new display order for tables/rooms (first id = position 1). */
export async function reorderTables(ids: string[]): Promise<void> {
  await invoke("reorder_tables", { ids });
}

export async function startRoom(id: string): Promise<TableRoom> {
  return await invoke<TableRoom>("start_room", { id });
}

/** Pause the timer, banking elapsed time so resuming continues from it. */
export async function pauseRoom(id: string): Promise<TableRoom> {
  return await invoke<TableRoom>("pause_room", { id });
}

/** End the session and clear its banked time (after the bill is settled or cancelled). */
export async function stopRoom(id: string): Promise<TableRoom> {
  return await invoke<TableRoom>("stop_room", { id });
}

/** Transfer or merge room elapsed time from one room to another. */
export async function transferRoomSession(fromId: string, toId: string): Promise<void> {
  await invoke("transfer_room_session", { fromId, toId });
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export async function createOrder(payload: NewOrderPayload): Promise<OrderResult> {
  return await invoke<OrderResult>("create_order", { order: payload });
}

// ---------------------------------------------------------------------------
// Settings & cashiers
// ---------------------------------------------------------------------------

export async function getSettings(): Promise<AppSettings> {
  const s = await invoke<Record<string, string>>("get_settings");
  return {
    taxEnabled: s.tax_enabled === "true",
    taxRate: parseFloat(s.tax_rate ?? "14") || 0,
    supervisorPin: s.supervisor_pin ?? "1234",
    pinProtectionEnabled: s.pin_protection_enabled !== "false",
    restaurantName: s.restaurant_name ?? "الملك للطباعة",
    printerName: s.printer_name ?? "",
  };
}

/** All settings as a raw key→value map (incl. counters like shift_counter). */
export async function getRawSettings(): Promise<Record<string, string>> {
  return await invoke<Record<string, string>>("get_settings");
}

/** Upsert a single arbitrary setting key. */
export async function setSettingValue(key: string, value: string): Promise<void> {
  await invoke("save_settings", { settings: { [key]: value } });
}

export async function saveSettings(s: AppSettings): Promise<void> {
  await invoke("save_settings", {
    settings: {
      tax_enabled: s.taxEnabled ? "true" : "false",
      tax_rate: String(s.taxRate),
      supervisor_pin: s.supervisorPin,
      pin_protection_enabled: s.pinProtectionEnabled ? "true" : "false",
      restaurant_name: s.restaurantName,
      printer_name: s.printerName,
    },
  });
}

export interface Cashier {
  username: string;
  name: string;
  password: string;
}

export async function getCashiers(): Promise<Cashier[]> {
  return await invoke<Cashier[]>("get_cashiers");
}

export async function saveCashier(c: Cashier): Promise<void> {
  await invoke("save_cashier", { username: c.username, name: c.name, password: c.password });
}

export async function deleteCashier(username: string): Promise<void> {
  await invoke("delete_cashier", { username });
}

// ---------------------------------------------------------------------------
// Shifts & expenses (stored in SQLite as shift aggregates)
// ---------------------------------------------------------------------------

/** Insert/update a shift. Passing a shift with status "closed" files it in history. */
export async function saveShift(shift: unknown): Promise<void> {
  await invoke("save_shift", { shift });
}

/** The currently open shift, or null. */
export async function getCurrentShift<T = any>(): Promise<T | null> {
  return await invoke<T | null>("get_current_shift");
}

/** All closed shifts, most recent first. */
export async function getShiftHistory<T = any>(): Promise<T[]> {
  return await invoke<T[]>("get_shift_history");
}

export async function clearShiftHistory(): Promise<void> {
  await invoke("clear_shift_history");
}

// ---------------------------------------------------------------------------
// Pending tickets (open order per table/room) — shared with the Captain app
// ---------------------------------------------------------------------------

export interface PendingRow {
  space_id: string;
  product_id: string;
  product_name: string;
  price: number;
  quantity: number;
  notes: string;
  destination: string;
}

export interface PendingItem {
  product_id: string;
  product_name: string;
  quantity: number;
  price: number;
  destination: string;
  notes: string;
}

/** Every open ticket as flat rows (to rebuild the table map on load). */
export async function getAllPending(): Promise<PendingRow[]> {
  return await invoke<PendingRow[]>("get_all_pending");
}

/** Replace a space's ticket with the given items (cashier only). */
export async function setPending(spaceId: string, items: PendingItem[]): Promise<void> {
  await invoke("set_pending", { spaceId, items });
}

export async function clearPending(spaceId: string): Promise<void> {
  await invoke("clear_pending", { spaceId });
}

export interface MoveItem {
  product_id: string;
  quantity: number;
}

/** Move item quantities between tickets (merge / move / split). */
export async function transferPending(
  fromSpace: string,
  toSpace: string,
  moves: MoveItem[]
): Promise<void> {
  await invoke("transfer_pending", { fromSpace, toSpace, moves });
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

/** Full sales report for a UTC datetime range; tz offset shifts day/hour buckets to local. */
export async function reportSales(
  fromIso: string,
  toIso: string,
  tzOffsetMinutes: number
): Promise<any> {
  return await invoke("report_sales", { from: fromIso, to: toIso, tzOffsetMinutes });
}

export async function reportInventory(): Promise<any> {
  return await invoke("report_inventory");
}

/** Create a local backup of the database; resolves to the saved file path. */
export async function backupDatabase(): Promise<string> {
  return await invoke<string>("backup_database");
}

/** Stage a replacement database (base64 of a .db file) to apply on next launch.
 *  Resolves to a status message; rejects if the file isn't a valid database. */
export async function restoreDatabase(base64Data: string): Promise<string> {
  return await invoke<string>("restore_database", { base64Data });
}

/** Send raw text to a named Windows printer (ESC/POS). Resolves to a status message. */
export async function printRaw(printerName: string, content: string): Promise<string> {
  return await invoke<string>("print_raw_to_printer", { printerName, content });
}

export async function reportMaterialUsage(fromIso: string, toIso: string): Promise<any[]> {
  return await invoke("report_material_usage", { from: fromIso, to: toIso });
}

/** Record a wasted product (deducts BOM stock). Resolves to now-low materials. */
export async function recordWaste(
  productId: string,
  quantity: number,
  reason: string,
  cashier: string
): Promise<string[]> {
  return await invoke<string[]>("record_waste", { productId, quantity, reason, cashier });
}

/** Waste ("الهدر") entries within a UTC datetime range, with totals. */
export async function reportWaste(fromIso: string, toIso: string): Promise<WasteReport> {
  return await invoke<WasteReport>("report_waste", { from: fromIso, to: toIso });
}

export async function reportExpenses(fromIso: string, toIso: string): Promise<any> {
  return await invoke("report_expenses", { from: fromIso, to: toIso });
}

export interface OrderHistoryItem {
  product_name: string;
  quantity: number;
  price: number;
  unit_cost: number;
  destination: string;
  notes: string;
}

export interface OrderHistory {
  id: string;
  order_number: number;
  order_type: string;
  table_id: string | null;
  table_name?: string | null;
  customer_id?: string | null;
  customer_name?: string | null;
  payment_method: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid_amount: number;
  remaining_amount: number;
  room_charge: number;
  cashier: string | null;
  created_at: string;
  shift_id: string | null;
  items: OrderHistoryItem[];
}

/** Paid invoices within a UTC datetime range, newest first, with their lines. */
export async function listOrders(fromIso: string, toIso: string): Promise<OrderHistory[]> {
  return await invoke<OrderHistory[]>("list_orders", { from: fromIso, to: toIso });
}

export interface UpdatePaymentMethodResult {
  order_id: string;
  payment_method: string;
  updated_shift?: any;
}

/** Update the payment method for a paid order, recalculating shift aggregates. */
export async function updateOrderPaymentMethod(
  orderId: string,
  paymentMethod: string
): Promise<UpdatePaymentMethodResult> {
  return await invoke<UpdatePaymentMethodResult>("update_order_payment_method", {
    orderId,
    paymentMethod,
  });
}

/** Persist an expense record (also queryable by date for reports). */
export async function recordExpense(
  id: string,
  shiftId: string,
  amount: number,
  reason: string,
  cashier: string,
  createdAt: string
): Promise<void> {
  await invoke("record_expense", { id, shiftId, amount, reason, cashier, createdAt });
}

/** Edit a stored expense (amount / reason). */
export async function updateExpense(id: string, amount: number, reason: string): Promise<void> {
  await invoke("update_expense", { id, amount, reason });
}

/** Remove a stored expense. */
export async function deleteExpense(id: string): Promise<void> {
  await invoke("delete_expense", { id });
}

// ---------------------------------------------------------------------------
// Suppliers ("التجار والموردين")
// ---------------------------------------------------------------------------

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  notes: string;
  opening_balance: number;
  created_at: string;
  total_purchases: number;
  total_paid: number;
  balance: number;
}

export interface SupplierTransaction {
  id: string;
  supplier_id: string;
  kind: "purchase" | "payment";
  amount: number;
  paid_amount: number;
  description: string;
  cashier: string;
  created_at: string;
}

export async function listSuppliers(): Promise<Supplier[]> {
  return await invoke<Supplier[]>("list_suppliers");
}

export async function saveSupplier(input: {
  id?: string;
  name: string;
  phone?: string;
  notes?: string;
  openingBalance?: number;
}): Promise<string> {
  return await invoke<string>("save_supplier", {
    id: input.id ?? "",
    name: input.name,
    phone: input.phone ?? "",
    notes: input.notes ?? "",
    openingBalance: input.openingBalance ?? 0,
  });
}

export async function deleteSupplier(id: string): Promise<void> {
  await invoke("delete_supplier", { id });
}

export async function addSupplierTransaction(input: {
  supplierId: string;
  kind: "purchase" | "payment";
  amount: number;
  paidAmount?: number;
  description?: string;
  cashier?: string;
}): Promise<string> {
  return await invoke<string>("add_supplier_transaction", {
    supplierId: input.supplierId,
    kind: input.kind,
    amount: input.amount,
    paidAmount: input.paidAmount ?? 0,
    description: input.description ?? "",
    cashier: input.cashier ?? "",
  });
}

export async function getSupplierTransactions(supplierId: string): Promise<SupplierTransaction[]> {
  return await invoke<SupplierTransaction[]>("get_supplier_transactions", { supplierId });
}

export async function deleteSupplierTransaction(id: string): Promise<void> {
  await invoke("delete_supplier_transaction", { id });
}

// ---------------------------------------------------------------------------
// Customers ("العملاء والحسابات")
// ---------------------------------------------------------------------------

export interface Customer {
  id: string;
  name: string;
  phone: string;
  notes: string;
  opening_balance: number;
  created_at: string;
  orders_count: number;
  total_billed: number;
  total_paid: number;
  balance: number;
}

export interface CustomerLedgerOrder {
  kind: "order";
  id: string;
  order_number: number;
  total: number;
  paid_amount: number;
  remaining_amount: number;
  payment_method: string;
  cashier: string;
  created_at: string;
}

export interface CustomerLedgerPayment {
  kind: "payment";
  id: string;
  amount: number;
  payment_method: string;
  note: string;
  cashier: string;
  created_at: string;
}

export interface CustomerLedger {
  customer: {
    id: string;
    name: string;
    phone: string;
    notes: string;
    opening_balance: number;
  };
  orders: CustomerLedgerOrder[];
  payments: CustomerLedgerPayment[];
}

export async function listCustomers(): Promise<Customer[]> {
  return await invoke<Customer[]>("list_customers");
}

export async function saveCustomer(input: {
  id?: string;
  name: string;
  phone?: string;
  notes?: string;
  openingBalance?: number;
}): Promise<string> {
  return await invoke<string>("save_customer", {
    id: input.id ?? "",
    name: input.name,
    phone: input.phone ?? "",
    notes: input.notes ?? "",
    openingBalance: input.openingBalance ?? 0,
  });
}

export async function deleteCustomer(id: string): Promise<void> {
  await invoke("delete_customer", { id });
}

export async function addCustomerPayment(input: {
  customerId: string;
  amount: number;
  paymentMethod: string;
  note?: string;
  cashier?: string;
  shiftId?: string | null;
}): Promise<{ id: string; updated_shift?: any }> {
  return await invoke<{ id: string; updated_shift?: any }>("add_customer_payment", {
    customerId: input.customerId,
    amount: input.amount,
    paymentMethod: input.paymentMethod,
    note: input.note ?? "",
    cashier: input.cashier ?? "",
    shiftId: input.shiftId ?? null,
  });
}

export async function getCustomerLedger(customerId: string): Promise<CustomerLedger> {
  return await invoke<CustomerLedger>("get_customer_ledger", { customerId });
}

export async function deleteCustomerPayment(id: string): Promise<void> {
  await invoke("delete_customer_payment", { id });
}
