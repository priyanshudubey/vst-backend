const express = require("express");
const router = express.Router();
const { check } = require("express-validator");
const vendorController = require("../controllers/vendorController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

// ALL routes here require Login (AuthMiddleware)
router.use(authMiddleware);

// Route: POST /api/vendors/add
// Desc: Add a new vendor
router.post(
  "/add",
  authorize(["ADMIN", "SALES"]),
  [
    check("name", "Vendor name is required").not().isEmpty(),
    check("phone_number", "Valid phone number is required")
      .isLength({ min: 10, max: 15 })
      .isNumeric(),
    check("address", "Address is required").not().isEmpty(),
  ],
  vendorController.addVendor,
);

// Route: GET /api/vendors/list
// Desc: Get all vendors
router.get(
  "/list",
  authorize(["ADMIN", "SALES"]),
  vendorController.getAllVendors,
);

router.put("/update/:id", authorize(["ADMIN"]), vendorController.updateVendor);
router.delete(
  "/delete/:id",
  authorize(["ADMIN"]),
  vendorController.deleteVendor,
);

module.exports = router;
