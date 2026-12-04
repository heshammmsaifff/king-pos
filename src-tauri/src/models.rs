use serde::{Deserialize, Serialize};

/// A menu category (e.g. "hot drinks").
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Category {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub icon: String,
    #[serde(default)]
    pub sort_order: i64,
    /// Where this category's products are prepared: "bar" | "kitchen".
    /// A product inherits its destination from its category.
    #[serde(default = "default_destination")]
    pub destination: String,
}

/// A raw material / inventory item, stored in its base unit (grams, ml, pieces).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawMaterial {
    pub id: String,
    pub name: String,
    /// "weight" | "liquid" | "discrete"
    pub unit_type: String,
    pub unit_label: String,
    pub current_stock: f64,
    #[serde(default)]
    pub cost_per_unit: f64,
    #[serde(default)]
    pub min_stock_alert: f64,
    /// Purchase package size in the base unit (0 = none), e.g. 750 for a bottle.
    #[serde(default)]
    pub package_size: f64,
    #[serde(default)]
    pub package_label: String,
}

/// A single Bill-of-Materials line for a product.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecipeItem {
    pub raw_material_id: String,
    pub quantity_required: f64,
}

/// A sellable product with its recipe (BOM).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub id: String,
    pub name: String,
    pub price: f64,
    #[serde(default)]
    pub category_id: String,
    /// "bar" | "kitchen"
    #[serde(default = "default_destination")]
    pub destination: String,
    #[serde(default)]
    pub icon: String,
    #[serde(default = "default_color")]
    pub color: String,
    /// Lowest allowed unit price after discount (0 = no limit).
    #[serde(default)]
    pub min_price: f64,
    #[serde(default)]
    pub recipe: Vec<RecipeItem>,
}

fn default_destination() -> String {
    "kitchen".to_string()
}
fn default_color() -> String {
    "#888888".to_string()
}

/// A table or PlayStation room.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableRoom {
    pub id: String,
    pub name: String,
    /// "table" | "ps_room"
    #[serde(rename = "type")]
    pub kind: String,
    pub hourly_rate: Option<f64>,
    /// "available" | "occupied"
    pub status: String,
    /// UTC RFC3339 timestamp when the CURRENT play segment started (None while
    /// paused). Total elapsed = accumulated_seconds + (now - start_time).
    pub start_time: Option<String>,
    /// Seconds banked from earlier segments of the current session (pauses).
    #[serde(default)]
    pub accumulated_seconds: i64,
    /// Manual display order (assigned on creation, reorderable in Admin).
    #[serde(default)]
    pub position: i64,
}

/// The full local menu payload returned to the Cashier UI and the Captain app.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MenuResponse {
    pub categories: Vec<Category>,
    pub products: Vec<Product>,
    pub tables: Vec<TableRoom>,
}

/// One line of an incoming order.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderItemInput {
    pub product_id: String,
    pub quantity: i64,
    #[serde(default)]
    pub notes: String,
}

/// A quantity of one product to move between tickets (merge / move / split).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MoveItem {
    pub product_id: String,
    pub quantity: i64,
}

/// Payload accepted by POST /api/orders and the create_order Tauri command.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewOrder {
    /// "dine_in" | "takeaway"
    #[serde(default = "default_order_type")]
    pub order_type: String,
    pub table_id: Option<String>,
    pub items: Vec<OrderItemInput>,
    pub payment_method: Option<String>,
    pub cashier: Option<String>,
    /// "cashier" | "captain"
    #[serde(default = "default_source")]
    pub source: String,
    /// If false, the order is recorded but not paid yet (kitchen ticket only).
    #[serde(default)]
    pub paid: bool,
    /// PlayStation-room time charge added to this bill (0 for tables/takeaway).
    #[serde(default)]
    pub room_charge: f64,
    /// Discount as a percentage of the items subtotal (0 = none).
    #[serde(default)]
    pub discount_percent: f64,
    /// A general note for the whole order, printed on the prep ticket(s).
    #[serde(default)]
    pub note: String,
    /// The shift this order belongs to (frontend shift id, e.g. "shift_<ms>").
    #[serde(default)]
    pub shift_id: Option<String>,
    /// Optional customer account for credit / partial payment tracking.
    #[serde(default)]
    pub customer_id: Option<String>,
    /// Actual amount paid at checkout (defaults to full total if omitted).
    #[serde(default)]
    pub paid_amount: Option<f64>,
}

fn default_order_type() -> String {
    "takeaway".to_string()
}
fn default_source() -> String {
    "cashier".to_string()
}

/// A stored order line, echoed back after creation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredOrderItem {
    pub product_id: String,
    pub product_name: String,
    pub quantity: i64,
    pub price: f64,
    pub destination: String,
    pub notes: String,
    #[serde(default)]
    pub unit_cost: f64,
}

/// Result of creating an order.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderResult {
    pub id: String,
    pub order_number: i64,
    pub order_type: String,
    pub table_id: Option<String>,
    pub items: Vec<StoredOrderItem>,
    pub subtotal: f64,
    pub tax: f64,
    pub total: f64,
    pub status: String,
    pub source: String,
    pub created_at: String,
    /// The payment method recorded on the order (echoed back so the cashier can
    /// route a finalized captain takeaway to cash vs card in its drawer).
    #[serde(default)]
    pub payment_method: Option<String>,
    /// Names of raw materials that dropped to/under their alert threshold.
    pub low_stock: Vec<String>,
    /// The updated shift aggregate if this was a takeaway order attributed to a shift.
    #[serde(default)]
    pub updated_shift: Option<serde_json::Value>,
    #[serde(default)]
    pub customer_id: Option<String>,
    #[serde(default)]
    pub paid_amount: f64,
    #[serde(default)]
    pub remaining_amount: f64,
}
