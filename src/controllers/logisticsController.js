const db = require("../config/db");

// --- 1. GET PENDING DISPATCHES ---
// Lists all orders that are waiting for trucks (CONFIRMED or PARTIAL)
exports.getPendingDispatches = async (req, res) => {
  try {
    const [bookings] = await db.query(`
      SELECT 
        b.id, 
        b.booking_date, 
        v.company_name, 
        v.name as vendor_contact, 
        b.status,
        b.dispatched_quantity_tons as total_sent,
        u.name as created_by
      FROM bookings b
      JOIN vendors v ON b.vendor_id = v.id
      JOIN users u ON b.created_by_user_id = u.id
      WHERE b.status IN ('CONFIRMED', 'PARTIAL')
      ORDER BY b.booking_date ASC
    `);

    res.json(bookings);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error fetching pending list" });
  }
};

// --- 2. GET ITEMS & HISTORY FOR A SPECIFIC BOOKING ---
// Used to populate the Dispatch Modal
exports.getDispatchDetails = async (req, res) => {
  const { bookingId } = req.params;
  try {
    // A. Get Ordered Items with Product Details
    const [items] = await db.query(
      `
      SELECT 
        bi.product_id, 
        p.product_name, 
        p.brand, 
        p.type_or_dimension,
        bi.quantity_tons as ordered_qty,
        p.current_stock_tons as warehouse_stock
      FROM booking_items bi
      JOIN products p ON bi.product_id = p.id
      WHERE bi.booking_id = ?
    `,
      [bookingId],
    );

    // B. Get Summary of what has already been sent (to calculate remaining)
    const [sentLogs] = await db.query(
      `
      SELECT product_id, SUM(loaded_quantity_tons) as sent_qty
      FROM delivery_orders
      WHERE booking_id = ?
      GROUP BY product_id
    `,
      [bookingId],
    );

    // C. Get Detailed Truck History (for the Right Side of Modal)
    const [history] = await db.query(
      `
      SELECT 
        do.id,
        do.vehicle_number,
        do.driver_name,
        do.loaded_quantity_tons,
        do.dispatch_date,
        p.product_name,
        u.name as dispatched_by
      FROM delivery_orders do
      JOIN products p ON do.product_id = p.id
      JOIN users u ON do.created_by_user_id = u.id
      WHERE do.booking_id = ?
      ORDER BY do.dispatch_date DESC
    `,
      [bookingId],
    );

    // D. Merge Logic: Calculate "Remaining Qty" for each item
    const dispatchableItems = items.map((item) => {
      const sent = sentLogs.find((l) => l.product_id === item.product_id);
      const sentQty = sent ? parseFloat(sent.sent_qty) : 0;
      return {
        ...item,
        sent_qty: sentQty,
        remaining_qty: item.ordered_qty - sentQty,
      };
    });

    res.json({ items: dispatchableItems, logs: history });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error fetching details" });
  }
};

// --- 3. CREATE DELIVERY ORDER (The Main Logic) ---
exports.createDeliveryOrder = async (req, res) => {
  const booking_id = Number(req.body.booking_id);
  const product_id = Number(req.body.product_id);
  const dispatch_qty = parseFloat(req.body.dispatch_qty);

  const { vehicle_number, driver_name, driver_number } = req.body;
  const userId = req.user.id;

  // Use connection for Transaction
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Validation: Check if Product is in Booking
    const [orderItem] = await connection.query(
      `SELECT quantity_tons FROM booking_items 
       WHERE booking_id = ? AND product_id = ?`,
      [booking_id, product_id],
    );

    if (orderItem.length === 0) {
      throw new Error(
        `Product ID ${product_id} is not part of Booking #${booking_id}.`,
      );
    }

    // 2. Validation: Prevent Over-Dispatching (Sending more than ordered)
    const [history] = await connection.query(
      `SELECT SUM(loaded_quantity_tons) as total_sent 
       FROM delivery_orders 
       WHERE booking_id = ? AND product_id = ?`,
      [booking_id, product_id],
    );

    const sentSoFar = parseFloat(history[0].total_sent || 0);
    const ordered = parseFloat(orderItem[0].quantity_tons);
    const remaining = ordered - sentSoFar;
    const currentDispatch = parseFloat(dispatch_qty);

    if (currentDispatch > remaining + 0.001) {
      throw new Error(
        `Cannot send ${dispatch_qty}T. Only ${remaining.toFixed(3)}T remaining for this item.`,
      );
    }

    // 3. Stock Check (REMOVED LIMIT, JUST LOCKING ROW)
    const [product] = await connection.query(
      "SELECT current_stock_tons, product_name FROM products WHERE id = ? FOR UPDATE",
      [product_id],
    );

    if (product.length === 0)
      throw new Error("Product not found in warehouse.");

    // --- CHANGE: REMOVED THE 'INSUFFICIENT STOCK' THROW ---
    // The code will now proceed to deduct stock even if (current_stock < currentDispatch)

    // 4. EXECUTE UPDATES

    // A. Deduct Stock from Inventory (Will go negative if needed)
    await connection.query(
      "UPDATE products SET current_stock_tons = current_stock_tons - ? WHERE id = ?",
      [currentDispatch, product_id],
    );

    // B. Create Delivery Order Record
    await connection.query(
      `INSERT INTO delivery_orders 
      (booking_id, created_by_user_id, vehicle_number, driver_name, driver_number, product_id, loaded_quantity_tons)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        booking_id,
        userId,
        vehicle_number,
        driver_name,
        driver_number,
        product_id,
        currentDispatch,
      ],
    );

    // C. Update Booking Totals
    await connection.query(
      `UPDATE bookings 
       SET dispatched_quantity_tons = dispatched_quantity_tons + ?
       WHERE id = ?`,
      [currentDispatch, booking_id],
    );

    // D. CHECK STATUS (PARTIAL vs COMPLETED)
    // We compare total ordered vs total sent for the ENTIRE booking
    const [check] = await connection.query(
      `SELECT 
        (SELECT SUM(quantity_tons) FROM booking_items WHERE booking_id = ?) as total_ordered,
        (SELECT dispatched_quantity_tons FROM bookings WHERE id = ?) as total_sent`,
      [booking_id, booking_id],
    );

    const totalOrdered = parseFloat(check[0].total_ordered || 0);
    const totalSent = parseFloat(check[0].total_sent || 0);

    // If sent is close enough to ordered, mark COMPLETED
    const newStatus =
      totalSent >= totalOrdered - 0.01 ? "COMPLETED" : "PARTIAL";

    await connection.query("UPDATE bookings SET status = ? WHERE id = ?", [
      newStatus,
      booking_id,
    ]);

    // E. Create Audit Log
    // We fetch the new stock level via subquery to ensure the log is accurate (even if negative)
    await connection.query(
      `INSERT INTO inventory_audit_log (product_id, action_type, quantity_change, new_stock_level, remarks, created_at)
       VALUES (?, 'DISPATCH_DO', ?, (SELECT current_stock_tons FROM products WHERE id = ?), ?, NOW())`,
      [
        product_id,
        -currentDispatch,
        product_id,
        `DO for Booking #${booking_id} - Vehicle: ${vehicle_number}`,
      ],
    );

    await connection.commit();
    res.json({
      message: "Delivery Order Created Successfully",
      status: newStatus,
    });
  } catch (error) {
    await connection.rollback();
    console.error("DO Creation Failed:", error);
    res.status(400).json({ message: error.message || "Dispatch Failed" });
  } finally {
    connection.release();
  }
};
