const db = require("../config/db");
const { validationResult } = require("express-validator");

// --- 1. ADD NEW VENDOR ---
exports.addVendor = async (req, res) => {
  // A. Validation
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { name, company_name, phone_number, address } = req.body;

  try {
    // B. Check for Duplicates (Phone Number must be unique)
    const [existing] = await db.query(
      "SELECT id FROM vendors WHERE phone_number = ?",
      [phone_number],
    );
    if (existing.length > 0) {
      return res
        .status(400)
        .json({ message: "Vendor with this phone number already exists" });
    }

    // C. Insert into DB
    const [result] = await db.query(
      "INSERT INTO vendors (name, company_name, phone_number, address) VALUES (?, ?, ?, ?)",
      [name, company_name, phone_number, address],
    );

    res.status(201).json({
      message: "Vendor added successfully",
      vendorId: result.insertId,
    });
  } catch (error) {
    console.error("Add Vendor Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- 2. GET ALL VENDORS (For Dropdowns) ---
exports.getAllVendors = async (req, res) => {
  try {
    const [vendors] = await db.query(
      "SELECT * FROM vendors ORDER BY created_at DESC",
    );
    res.json(vendors);
  } catch (error) {
    console.error("Get Vendors Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- UPDATE VENDOR ---
exports.updateVendor = async (req, res) => {
  const { id } = req.params;
  const { name, company_name, phone_number, address } = req.body;

  try {
    const [result] = await db.query(
      "UPDATE vendors SET name = ?, company_name = ?, phone_number = ?, address = ? WHERE id = ?",
      [name, company_name, phone_number, address, id],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.json({ message: "Vendor updated successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- DELETE VENDOR ---
exports.deleteVendor = async (req, res) => {
  const { id } = req.params;

  try {
    // Attempt delete
    const [result] = await db.query("DELETE FROM vendors WHERE id = ?", [id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    res.json({ message: "Vendor deleted successfully" });
  } catch (error) {
    // Handle Foreign Key Constraint (If vendor has bookings)
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(400).json({
        message:
          "Cannot delete: This vendor has existing bookings. Delete their orders first.",
      });
    }
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};
