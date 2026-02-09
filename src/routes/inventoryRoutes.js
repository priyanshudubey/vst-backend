const express = require("express");
const router = express.Router();
const { check } = require("express-validator");
const inventoryController = require("../controllers/inventoryController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

// Protect all routes
router.use(authMiddleware);

// Route: POST /api/inventory/add
// Desc: Create a new product definition
router.post(
  "/add",
  authMiddleware,
  authorize(["ADMIN", "BILLING"]),
  [
    check("product_name", "Product name is required").not().isEmpty(),
    check("brand", "Brand is required").not().isEmpty(),
    check("type_or_dimension", "Type/Dimension is required").not().isEmpty(),
    // Optional: Validate that stock is a number if provided
    check("initial_stock", "Stock must be a number").optional().isNumeric(),
  ],
  inventoryController.addProduct,
);

// Route: POST /api/inventory/stock-in
// Desc: Add more stock to an existing product
router.post(
  "/stock-in",
  authMiddleware,
  authorize(["ADMIN", "BILLING"]),
  [
    check("product_id", "Product ID is required").not().isEmpty(),
    check("quantity_tons", "Quantity must be a positive number").isFloat({
      min: 0.01,
    }),
  ],
  inventoryController.addStock,
);

// Route: GET /api/inventory/list
// Desc: Get all products and their current stock
router.get(
  "/list",
  authMiddleware,
  authorize(["ADMIN", "BILLING", "SALES", "LOGISTICS"]),
  inventoryController.getInventory,
);

router.put(
  "/update/:id",
  authMiddleware,
  authorize(["ADMIN", "BILLING"]),
  inventoryController.updateProduct,
);
router.delete(
  "/delete/:id",
  authMiddleware,
  authorize(["ADMIN", "BILLING"]),
  inventoryController.deleteProduct,
);

module.exports = router;
