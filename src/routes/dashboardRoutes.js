const express = require("express");
const router = express.Router();
const dashboardController = require("../controllers/dashboardController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

router.use(authMiddleware);

// Route: GET /api/dashboard
// Desc: The Main Home Screen Data
router.get(
  "/",
  authorize(["ADMIN", "BILLING", "LOGISTICS", "SALES"]),
  dashboardController.getDashboardStats,
);

module.exports = router;
