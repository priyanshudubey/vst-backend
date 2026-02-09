require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

// Import Routes
const adminRoutes = require("./src/routes/adminRoutes");
const vendorRoutes = require("./src/routes/vendorRoutes");
const inventoryRoutes = require("./src/routes/inventoryRoutes");
const bookingRoutes = require("./src/routes/bookingRoutes");
const dashboardRoutes = require("./src/routes/dashboardRoutes");
const logisticsRoutes = require("./src/routes/logisticsRoutes");
const reportRoutes = require("./src/routes/reportRoutes");
const userRoutes = require("./src/routes/userRoutes");

const app = express();

// --- Middlewares ---
app.use(helmet());
app.use(cors());
app.use(express.json());

// --- Routes ---
app.use("/api/auth", adminRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/logistics", logisticsRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/users", userRoutes);

// --- Base Route (Health Check) ---
app.get("/", (req, res) => {
  res.send("Inventory API is running securely.");
});

// --- Server Start ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
