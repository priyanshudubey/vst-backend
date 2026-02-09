const express = require("express");
const router = express.Router();
const userController = require("../controllers/userController");
const authMiddleware = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

// All routes require ADMIN role
router.get(
  "/",
  authMiddleware,
  authorize(["ADMIN"]),
  userController.getAllUsers,
);
router.post(
  "/create",
  authMiddleware,
  authorize(["ADMIN"]),
  userController.createUser,
);
router.delete(
  "/:id",
  authMiddleware,
  authorize(["ADMIN"]),
  userController.deleteUser,
);

module.exports = router;
