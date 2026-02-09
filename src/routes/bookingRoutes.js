const express = require("express");
const router = express.Router();
const { check } = require("express-validator");
const bookingController = require("../controllers/bookingController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

router.use(authMiddleware);

router.post(
  "/create",
  authMiddleware,
  authorize(["ADMIN", "SALES"]),
  [
    check("vendor_id", "Vendor is required").not().isEmpty(),

    // New Validations for your specific columns
    check("gst_type", "Invalid GST Type").isIn(["EXTRA", "INCLUSIVE"]),
    check("booking_date", "Date must be valid (YYYY-MM-DD)")
      .optional()
      .isISO8601()
      .toDate(),
    check("freight_type", "Invalid Freight Type").isIn(["EXTRA", "INCLUSIVE"]),
    check("processing_state", "Invalid Processing State").isIn([
      "STRAIGHT",
      "CUT_INTO_PIECES",
    ]),

    check("items", "Items must be a list").isArray({ min: 1 }),
    check("items.*.product_id", "Product ID required").not().isEmpty(),
    check("items.*.quantity_tons", "Quantity required").isFloat({ min: 0.001 }),
    check("items.*.rate", "Rate required").isFloat({ min: 1 }),
  ],
  bookingController.createBooking,
);

// Route: GET /api/bookings/list
// Desc: Get ALL bookings (The main dashboard table)
router.get(
  "/list",
  authMiddleware,
  authorize(["ADMIN", "SALES"]),
  bookingController.getAllBookings,
);

// Route: GET /api/bookings/vendor/:vendorId
// Desc: Get history for a specific vendor (e.g., /api/bookings/vendor/1)
router.get(
  "/vendor/:vendorId",
  authMiddleware,
  authorize(["ADMIN"]),
  bookingController.getBookingsByVendor,
);

// Route: GET /api/bookings/product/:productId
// Desc: See who bought a specific product (e.g., /api/bookings/product/5)
router.get(
  "/product/:productId",
  authMiddleware,
  authorize(["ADMIN"]),
  bookingController.getBookingsByProduct,
);

// Route: PATCH /api/bookings/cancel/:bookingId
// Desc: Cancel an order and restock items
router.patch(
  "/cancel/:bookingId",
  authMiddleware,
  authorize(["ADMIN"]),
  bookingController.cancelBooking,
);

// Route: PATCH /api/bookings/dispatch/:bookingId
router.patch(
  "/dispatch/:bookingId",
  authMiddleware,
  authorize(["ADMIN"]),
  bookingController.dispatchBooking,
);

// GET /api/bookings/:bookingId
router.get(
  "/:bookingId",
  authMiddleware,
  authorize(["ADMIN"]),
  bookingController.getBookingDetails,
);

// PUT /api/bookings/update/:bookingId
router.put(
  "/update/:bookingId",
  authMiddleware,
  authorize(["ADMIN"]),
  bookingController.updateBooking,
);

module.exports = router;
