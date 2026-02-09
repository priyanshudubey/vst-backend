const db = require("../config/db");
const { validationResult } = require("express-validator");

exports.createBooking = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const {
    vendor_id,
    booking_date,
    gst_type,
    freight_type,
    processing_state,
    dispatched_from,
    items,
  } = req.body;

  const finalBookingDate = booking_date || new Date();
  const userId = req.user.id;
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    let grandTotal = 0;

    // 1. Calculate Totals (BUT DO NOT DEDUCT STOCK)
    for (const item of items) {
      // Optional: You can still check if product exists, but don't lock/deduct
      const [productRows] = await connection.query(
        "SELECT id FROM products WHERE id = ?",
        [item.product_id],
      );

      if (productRows.length === 0) {
        throw new Error(`Product ID ${item.product_id} not found`);
      }

      // We removed the "Insufficient Stock" check here because you might
      // book an order today for stock arriving tomorrow.

      grandTotal += parseFloat(item.quantity_tons) * parseFloat(item.rate);
    }

    // 2. Create Booking Record
    const [bookingResult] = await connection.query(
      `INSERT INTO bookings 
        (vendor_id, created_by_user_id, booking_date, total_amount, gst_type, freight_type, processing_state, dispatched_from, status) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED')`,
      [
        vendor_id,
        userId,
        finalBookingDate,
        grandTotal,
        gst_type,
        freight_type,
        processing_state,
        dispatched_from || null,
      ],
    );

    const bookingId = bookingResult.insertId;

    // 3. Save Items Only (NO STOCK DEDUCTION)
    for (const item of items) {
      await connection.query(
        "INSERT INTO booking_items (booking_id, product_id, quantity_tons, rate_per_ton) VALUES (?, ?, ?, ?)",
        [bookingId, item.product_id, item.quantity_tons, item.rate],
      );
    }

    await connection.commit();

    res.status(201).json({
      message: "Booking confirmed (Pending Dispatch)",
      booking_id: bookingId,
      total_amount: grandTotal,
    });
  } catch (error) {
    await connection.rollback();
    console.error("Booking Error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  } finally {
    connection.release();
  }
};

// --- 2. GET ALL BOOKINGS (Master List) ---
exports.getAllBookings = async (req, res) => {
  try {
    // We JOIN with 'vendors' to show the Name, not just the ID
    const sql = `
      SELECT 
        b.id as booking_id,
        v.name as vendor_name,
        b.booking_date,
        b.total_amount,
        b.status,
        u.username as booked_by
      FROM bookings b
      JOIN vendors v ON b.vendor_id = v.id
      LEFT JOIN users u ON b.created_by_user_id = u.id
      ORDER BY b.booking_date DESC
    `;

    const [rows] = await db.query(sql);
    res.json(rows);
  } catch (error) {
    console.error("Get All Bookings Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- 3. GET BOOKINGS BY VENDOR (Client Report) ---
exports.getBookingsByVendor = async (req, res) => {
  const { vendorId } = req.params;

  try {
    const sql = `
      SELECT 
        b.id as booking_id,
        b.booking_date,
        b.total_amount,
        b.status,
        b.dispatched_from
      FROM bookings b
      WHERE b.vendor_id = ?
      ORDER BY b.booking_date DESC
    `;

    const [rows] = await db.query(sql, [vendorId]);

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ message: "No bookings found for this vendor" });
    }
    res.json(rows);
  } catch (error) {
    console.error("Vendor Bookings Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- 4. GET BOOKINGS BY PRODUCT (Sales Analysis) ---
// This is powerful: It finds every time a specific product was sold
exports.getBookingsByProduct = async (req, res) => {
  const { productId } = req.params;

  try {
    const sql = `
      SELECT 
        b.id as booking_id,
        v.name as vendor_name,
        b.booking_date,
        bi.quantity_tons,   -- Specific qty of THIS product in that order
        bi.rate_per_ton,
        (bi.quantity_tons * bi.rate_per_ton) as item_total
      FROM booking_items bi
      JOIN bookings b ON bi.booking_id = b.id
      JOIN vendors v ON b.vendor_id = v.id
      WHERE bi.product_id = ?
      ORDER BY b.booking_date DESC
    `;

    const [rows] = await db.query(sql, [productId]);
    res.json(rows);
  } catch (error) {
    console.error("Product Bookings Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- 5. CANCEL BOOKING (The Undo Button) ---
exports.cancelBooking = async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user.id;

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // A. Find the Booking
    const [booking] = await connection.query(
      "SELECT status FROM bookings WHERE id = ? FOR UPDATE",
      [bookingId],
    );

    if (booking.length === 0) {
      throw new Error("Booking not found");
    }
    const currentStatus = booking[0].status;

    if (currentStatus === "CANCELLED") {
      throw new Error("This booking is already cancelled");
    }

    if (currentStatus === "DISPATCHED") {
      const [items] = await connection.query(
        "SELECT product_id, quantity_tons FROM booking_items WHERE booking_id = ?",
        [bookingId],
      );

      for (const item of items) {
        await connection.query(
          "UPDATE products SET current_stock_tons = current_stock_tons + ? WHERE id = ?",
          [item.quantity_tons, item.product_id],
        );

        await connection.query(
          "INSERT INTO inventory_audit_log (product_id, action_type, quantity_change, new_stock_level, remarks) VALUES (?, ?, ?, (SELECT current_stock_tons FROM products WHERE id = ?), ?)",
          [
            item.product_id,
            "BOOKING_CANCELLED",
            item.quantity_tons, // Positive number (Stock In)
            item.product_id,
            `Cancelled Booking #${bookingId} by Admin ${userId}`,
          ],
        );
        // Add Audit Log for Restock...
      }
    }

    // D. Mark Status as CANCELLED
    await connection.query(
      'UPDATE bookings SET status = "CANCELLED" WHERE id = ?',
      [bookingId],
    );

    await connection.commit();
    res.json({ message: "Booking cancelled and stock restored successfully" });
  } catch (error) {
    await connection.rollback();
    console.error("Cancel Booking Error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  } finally {
    connection.release();
  }
};

exports.dispatchBooking = async (req, res) => {
  const { bookingId } = req.params;

  // Get a connection from the pool so we can use transactions
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Check current booking status (Locking the row)
    const [booking] = await connection.query(
      "SELECT status FROM bookings WHERE id = ? FOR UPDATE",
      [bookingId],
    );

    if (booking.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Booking not found" });
    }

    if (booking[0].status === "DISPATCHED") {
      await connection.rollback();
      return res.status(400).json({ message: "Already Dispatched" });
    }

    if (booking[0].status === "CANCELLED") {
      await connection.rollback();
      return res
        .status(400)
        .json({ message: "Cannot dispatch cancelled order" });
    }

    // 2. Get Items to Deduct
    const [items] = await connection.query(
      "SELECT product_id, quantity_tons FROM booking_items WHERE booking_id = ?",
      [bookingId],
    );

    // 3. Process Stock Deduction (Allowing Negatives)
    for (const item of items) {
      // We still lock the product row to prevent race conditions
      const [product] = await connection.query(
        "SELECT id, product_name, current_stock_tons FROM products WHERE id = ? FOR UPDATE",
        [item.product_id],
      );

      // Handle "Product Deleted" edge case
      if (product.length === 0) {
        throw new Error(
          `Product ID ${item.product_id} no longer exists in inventory.`,
        );
      }

      // --- CHANGE START: REMOVED STOCK CHECK ---
      // We no longer throw an error if (current < required).
      // We just let the math happen.
      // -----------------------------------------

      // Deduct Stock (This will go negative if needed)
      await connection.query(
        "UPDATE products SET current_stock_tons = current_stock_tons - ? WHERE id = ?",
        [item.quantity_tons, item.product_id],
      );

      // Log the movement
      // The subquery (SELECT current_stock_tons...) ensures we log the exact new value (even if negative)
      await connection.query(
        `INSERT INTO inventory_audit_log 
        (product_id, action_type, quantity_change, remarks, created_at) 
        VALUES (?, 'DISPATCH', ?, ?, NOW())`,
        [
          item.product_id,
          -item.quantity_tons, // Negative number for log
          `Dispatch Booking #${bookingId}`,
        ],
      );
    }

    // 4. Update Booking Status
    await connection.query(
      'UPDATE bookings SET status = "DISPATCHED" WHERE id = ?',
      [bookingId],
    );

    await connection.commit();
    res.json({ message: "Order Dispatched (Stock Updated)" });
  } catch (error) {
    await connection.rollback();
    console.error("Dispatch Error:", error);
    res.status(400).json({ message: error.message || "Dispatch Failed" });
  } finally {
    connection.release();
  }
};

// ---  GET FULL BOOKING DETAILS ---
exports.getBookingDetails = async (req, res) => {
  const { bookingId } = req.params;

  try {
    // --- 1. Fetch Header Info (Booking + Vendor Info + Creator Name) ---
    const [booking] = await db.query(
      `
      SELECT 
        b.*, 
        v.name as vendor_contact, 
        v.company_name, 
        v.address as vendor_address, 
        v.phone_number,
        u.name as created_by_name  -- Changed to u.name if you want full name, or u.username
      FROM bookings b
      JOIN vendors v ON b.vendor_id = v.id
      JOIN users u ON b.created_by_user_id = u.id
      WHERE b.id = ?
    `,
      [bookingId],
    );

    if (booking.length === 0) {
      return res.status(404).json({ message: "Booking not found" });
    }

    // --- 2. Fetch Ordered Items (Item + Product Details) ---
    const [items] = await db.query(
      `
      SELECT 
        bi.*, 
        p.product_name, 
        p.brand, 
        p.type_or_dimension
      FROM booking_items bi
      JOIN products p ON bi.product_id = p.id
      WHERE bi.booking_id = ?
    `,
      [bookingId],
    );

    // --- 3. (NEW) Fetch Dispatch/Logistics Logs ---
    const [logs] = await db.query(
      `
      SELECT 
        do.id,
        do.vehicle_number,
        do.driver_name,
        do.driver_number,
        do.loaded_quantity_tons,
        do.dispatch_date,
        p.product_name,         -- Shows which product was on this truck
        u.name as dispatched_by -- Shows who (Logistics/Admin) sent the truck
      FROM delivery_orders do
      JOIN products p ON do.product_id = p.id
      JOIN users u ON do.created_by_user_id = u.id
      WHERE do.booking_id = ?
      ORDER BY do.dispatch_date DESC
    `,
      [bookingId],
    );

    // --- 4. Combine and Send ---
    res.json({
      ...booking[0], // The header object (company_name, total_amount, etc.)
      items: items, // The array of ordered items
      logs: logs, // The array of dispatched trucks
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error fetching details" });
  }
};

// --- NEW: UPDATE BOOKING (Only if CONFIRMED) ---
exports.updateBooking = async (req, res) => {
  const { bookingId } = req.params;
  const {
    vendor_id,
    booking_date,
    gst_type,
    freight_type,
    processing_state,
    dispatched_from,
    items,
  } = req.body;

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Security Check: Is it editable?
    const [existing] = await connection.query(
      "SELECT status FROM bookings WHERE id = ? FOR UPDATE",
      [bookingId],
    );

    if (existing.length === 0) throw new Error("Booking not found");
    if (existing[0].status !== "CONFIRMED") {
      throw new Error(`Cannot edit booking in ${existing[0].status} state.`);
    }

    // 2. Calculate New Total
    let grandTotal = 0;
    for (const item of items) {
      grandTotal += parseFloat(item.quantity_tons) * parseFloat(item.rate);
    }

    // 3. Update Header Info
    await connection.query(
      `UPDATE bookings SET 
        vendor_id = ?, 
        booking_date = ?, 
        total_amount = ?, 
        gst_type = ?, 
        freight_type = ?, 
        processing_state = ?, 
        dispatched_from = ? 
       WHERE id = ?`,
      [
        vendor_id,
        booking_date,
        grandTotal,
        gst_type,
        freight_type,
        processing_state,
        dispatched_from,
        bookingId,
      ],
    );

    // 4. Update Items (Strategy: Delete All Old -> Insert All New)
    // This is much safer than trying to diff the changes row by row.
    await connection.query("DELETE FROM booking_items WHERE booking_id = ?", [
      bookingId,
    ]);

    for (const item of items) {
      await connection.query(
        "INSERT INTO booking_items (booking_id, product_id, quantity_tons, rate_per_ton) VALUES (?, ?, ?, ?)",
        [bookingId, item.product_id, item.quantity_tons, item.rate],
      );
    }

    await connection.commit();
    res.json({
      message: "Booking Updated Successfully",
      total_amount: grandTotal,
    });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ message: error.message || "Server Error" });
  } finally {
    connection.release();
  }
};
