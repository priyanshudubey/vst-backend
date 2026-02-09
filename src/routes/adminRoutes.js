const express = require("express");
const router = express.Router();
const { check } = require("express-validator");
const authController = require("../controllers/authController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

// Route: POST /api/admin/login
// Public Access
router.post(
  "/login",
  [
    check("username", "Username is required").not().isEmpty(),
    check("password", "Password is required").exists(),
  ],
  authController.login,
);

// Route: POST /api/admin/create
// Protected Access (Requires Token)
router.post(
  "/create",
  [
    authMiddleware,
    authorize(["ADMIN"]),
    check("username", "Username is required").not().isEmpty(),
    check("password", "Password must be 6+ chars").isLength({ min: 6 }),
    check("role", "Invalid Role").isIn([
      "ADMIN",
      "SALES",
      "LOGISTICS",
      "BILLING",
    ]),
  ],
  authController.createAdmin,
);

module.exports = router;
