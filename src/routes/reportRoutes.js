const express = require("express");
const router = express.Router();
const reportController = require("../controllers/reportController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

// GET /api/reports/range?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
router.get(
  "/range",
  authMiddleware,
  authorize(["ADMIN"]), // Only Admin sees financial reports
  reportController.getRangeReport,
);

router.get(
  "/vendor-history",
  authMiddleware,
  authorize(["ADMIN"]),
  reportController.getVendorHistory,
);
router.get(
  "/product-sales",
  authMiddleware,
  authorize(["ADMIN"]),
  reportController.getProductSales,
);

module.exports = router;
