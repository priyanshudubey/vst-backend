const db = require("../config/db");
const { validationResult } = require("express-validator");

// --- 1. ADD NEW PRODUCT ---
exports.addProduct = async (req, res) => {
  // A. Validation
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { product_name, brand, type_or_dimension, initial_stock } = req.body;

  try {
    // B. Check for Duplicates
    // A product is unique if Name + Brand + Type match exactly
    const [existing] = await db.query(
      "SELECT id FROM products WHERE product_name = ? AND brand = ? AND type_or_dimension = ?",
      [product_name, brand, type_or_dimension],
    );

    if (existing.length > 0) {
      return res
        .status(400)
        .json({ message: "This exact product already exists" });
    }

    const [result] = await db.query(
      "INSERT INTO products (product_name, brand, type_or_dimension, current_stock_tons) VALUES (?, ?, ?, ?)",
      [product_name, brand, type_or_dimension, initial_stock || 0],
    );

    res.status(201).json({
      message: "Product added to inventory",
      productId: result.insertId,
    });
  } catch (error) {
    console.error("Add Product Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- 2. GET INVENTORY LIST ---
exports.getInventory = async (req, res) => {
  try {
    const [products] = await db.query(
      "SELECT * FROM products WHERE is_active = TRUE ORDER BY brand, type_or_dimension",
    );
    res.json(products);
  } catch (error) {
    console.error("Get Inventory Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- 3. ADD STOCK (Restocking) ---
exports.addStock = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { product_id, quantity_tons, remarks } = req.body;

  try {
    // A. Verify Product Exists
    const [product] = await db.query("SELECT * FROM products WHERE id = ?", [
      product_id,
    ]);
    if (product.length === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    // B. Update the Main Stock Level
    // We use "current_stock_tons + ?" to ensure we add to existing, not overwrite
    await db.query(
      "UPDATE products SET current_stock_tons = current_stock_tons + ? WHERE id = ?",
      [quantity_tons, product_id],
    );

    // C. Fetch New Total (For the logs)
    const [updatedProduct] = await db.query(
      "SELECT current_stock_tons FROM products WHERE id = ?",
      [product_id],
    );
    const newStock = updatedProduct[0].current_stock_tons;

    // D. Add entry to Audit Log (CRITICAL FOR BUSINESS)
    // This proves "When" and "How much" was added
    await db.query(
      "INSERT INTO inventory_audit_log (product_id, action_type, quantity_change, new_stock_level) VALUES (?, ?, ?, ?)",
      [product_id, "STOCK_IN", quantity_tons, newStock],
    );

    res.json({
      message: "Stock updated successfully",
      added: quantity_tons,
      total_now: newStock,
    });
  } catch (error) {
    console.error("Add Stock Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// UPDATE PRODUCT DETAILS (Metadata Only) ---
exports.updateProduct = async (req, res) => {
  const { id } = req.params;
  const { product_name, brand, type_or_dimension } = req.body;

  try {
    // Note: We intentionally DO NOT update current_stock_tons here.
    const [result] = await db.query(
      "UPDATE products SET product_name = ?, brand = ?, type_or_dimension = ? WHERE id = ?",
      [product_name, brand, type_or_dimension, id],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({ message: "Product details updated successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- DELETE PRODUCT (With Safety Check) ---
exports.deleteProduct = async (req, res) => {
  const { id } = req.params;
  try {
    await db.query("DELETE FROM products WHERE id = ?", [id]);
    res.json({ message: "Product deleted" });
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res
        .status(400)
        .json({ message: "Cannot delete: Product has sales history." });
    }
    res.status(500).json({ message: "Server error" });
  }
};
