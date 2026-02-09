const db = require("../config/db");

exports.getRangeReport = async (req, res) => {
  try {
    // 1. Get Dates from Query Params (Default to TODAY if missing)
    const { startDate, endDate } = req.query;

    // Validate
    if (!startDate || !endDate) {
      return res
        .status(400)
        .json({ message: "Start and End dates are required" });
    }

    // Adjust End Date to include the full day (23:59:59)
    // If user selects '2023-10-01', we want everything up to the end of that day.
    const startStr = `${startDate} 00:00:00`;
    const endStr = `${endDate} 23:59:59`;

    // --- A. SUMMARY STATS ---
    const [bookingStats] = await db.query(
      `
      SELECT 
        COUNT(*) as orders_count,
        COALESCE(SUM(total_amount), 0) as total_revenue
      FROM bookings 
      WHERE booking_date BETWEEN ? AND ?
    `,
      [startStr, endStr],
    );

    const [stockStats] = await db.query(
      `
      SELECT 
        COALESCE(SUM(CASE WHEN action_type = 'STOCK_IN' THEN quantity_change ELSE 0 END), 0) as stock_added_tons,
        COALESCE(SUM(CASE WHEN action_type = 'DISPATCH_DO' THEN ABS(quantity_change) ELSE 0 END), 0) as stock_dispatched_tons
      FROM inventory_audit_log
      WHERE created_at BETWEEN ? AND ?
    `,
      [startStr, endStr],
    );

    // --- B. BOOKINGS LIST ---
    const [bookings] = await db.query(
      `
      SELECT 
        b.id, 
        b.booking_date, 
        b.total_amount, 
        b.status,
        v.company_name as vendor_name 
      FROM bookings b
      JOIN vendors v ON b.vendor_id = v.id
      WHERE b.booking_date BETWEEN ? AND ?
      ORDER BY b.booking_date DESC
    `,
      [startStr, endStr],
    );

    // --- C. INVENTORY LOGS ---
    const [movements] = await db.query(
      `
      SELECT 
        l.action_type,
        l.quantity_change,
        l.remarks,
        l.created_at,
        p.product_name,
        p.brand,
        p.type_or_dimension
      FROM inventory_audit_log l
      JOIN products p ON l.product_id = p.id
      WHERE l.created_at BETWEEN ? AND ?
      ORDER BY l.created_at DESC
    `,
      [startStr, endStr],
    );

    res.json({
      range: { start: startDate, end: endDate },
      stats: {
        orders_count: bookingStats[0].orders_count,
        total_revenue: bookingStats[0].total_revenue,
        stock_added_tons: stockStats[0].stock_added_tons,
        stock_dispatched_tons: stockStats[0].stock_dispatched_tons,
      },
      bookings,
      movements,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error generating report" });
  }
};

exports.getVendorHistory = async (req, res) => {
  const { vendorId } = req.query;
  try {
    const [bookings] = await db.query(
      `
      SELECT b.*, v.company_name, u.username as booked_by
      FROM bookings b
      JOIN vendors v ON b.vendor_id = v.id
      JOIN users u ON b.created_by_user_id = u.id
      WHERE b.vendor_id = ?
      ORDER BY b.booking_date DESC
    `,
      [vendorId],
    );

    // Calculate totals
    let totalSpent = 0;
    let totalOrders = bookings.length;
    bookings.forEach((b) => (totalSpent += parseFloat(b.total_amount)));

    res.json({ bookings, summary: { totalSpent, totalOrders } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

// --- 3. PRODUCT SALES REPORT ---
exports.getProductSales = async (req, res) => {
  const { productId } = req.query;
  try {
    const [sales] = await db.query(
      `
      SELECT 
        bi.booking_id,
        bi.quantity_tons,
        bi.rate_per_ton,
        (bi.quantity_tons * bi.rate_per_ton) as total_value,
        b.booking_date,
        v.company_name,
        b.status
      FROM booking_items bi
      JOIN bookings b ON bi.booking_id = b.id
      JOIN vendors v ON b.vendor_id = v.id
      WHERE bi.product_id = ?
      ORDER BY b.booking_date DESC
    `,
      [productId],
    );

    let totalSoldTons = 0;
    let totalRevenue = 0;
    sales.forEach((s) => {
      totalSoldTons += parseFloat(s.quantity_tons);
      totalRevenue += parseFloat(s.total_value);
    });

    res.json({ sales, summary: { totalSoldTons, totalRevenue } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};
