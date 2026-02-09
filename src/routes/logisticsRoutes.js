const express = require("express");
const router = express.Router();
const logisticsController = require("../controllers/logisticsController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

// 1. Dashboard List (Pending Orders)
router.get(
  "/pending",
  authMiddleware,
  authorize(["ADMIN", "LOGISTICS"]),
  logisticsController.getPendingDispatches,
);

// 2. Get Items for a specific order (to fill the modal)
router.get(
  "/items/:bookingId",
  authMiddleware,
  authorize(["ADMIN", "LOGISTICS"]),
  logisticsController.getDispatchDetails,
);

// 3. Create DO
router.post(
  "/create-do",
  authMiddleware,
  authorize(["ADMIN", "LOGISTICS"]),
  logisticsController.createDeliveryOrder,
);

module.exports = router;
