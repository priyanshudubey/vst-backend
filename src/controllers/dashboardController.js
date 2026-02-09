const db = require("../config/db");

exports.getDashboardStats = async (req, res) => {
  try {
    // 1. Timezone-Safe Date Range (For "Today")
    // This ensures 'Today' means your local server time, not UTC
    const todayStart = new Date().toISOString().split("T")[0] + " 00:00:00";
    const todayEnd = new Date().toISOString().split("T")[0] + " 23:59:59";

    // --- QUERY 1: TODAY'S SALES ---
    const [salesData] = await db.query(
      `
      SELECT 
        COUNT(*) as total_orders,
        COALESCE(SUM(total_amount), 0) as total_revenue
      FROM bookings 
      WHERE booking_date BETWEEN ? AND ? 
      AND status != 'CANCELLED'
    `,
      [todayStart, todayEnd],
    );

    // --- QUERY 2: LOW STOCK ALERTS ---
    const [lowStockItems] = await db.query(`
      SELECT id, product_name, brand, type_or_dimension, current_stock_tons 
      FROM products 
      WHERE current_stock_tons < 10 AND is_active = TRUE
      ORDER BY current_stock_tons ASC
    `);

    // --- QUERY 3: WAREHOUSE SUMMARY ---
    const [inventorySummary] = await db.query(`
      SELECT 
        COUNT(*) as unique_products,
        COALESCE(SUM(current_stock_tons), 0) as total_tons_in_godown
      FROM products 
      WHERE is_active = TRUE
    `);

    // --- QUERY 4: RECENT ORDERS (For the Table) ---
    const [recentOrders] = await db.query(`
      SELECT b.id, b.booking_date, v.company_name, b.total_amount, b.status 
      FROM bookings b
      JOIN vendors v ON b.vendor_id = v.id
      ORDER BY b.booking_date DESC 
      LIMIT 5
    `);

    // --- QUERY 5: RECENT ACTIVITY (For the Timeline) ---
    const [recentActivity] = await db.query(`
      SELECT 
        l.action_type,
        l.quantity_change,
        l.remarks,
        l.created_at,
        p.product_name,
        p.type_or_dimension
      FROM inventory_audit_log l
      JOIN products p ON l.product_id = p.id
      ORDER BY l.created_at DESC
      LIMIT 5
    `);

    // --- MATH: Calculate Average Order Value (AOV) ---
    // The previous code missed this step!
    const revenue = parseFloat(salesData[0].total_revenue || 0);
    const orders = parseInt(salesData[0].total_orders || 0);
    const aov = orders > 0 ? revenue / orders : 0;

    // --- RESPONSE ---
    res.json({
      today_overview: {
        ...salesData[0],
        average_order_value: aov.toFixed(2), // Adding the calculated value here
      },
      warehouse_summary: inventorySummary[0],
      alerts: {
        low_stock_count: lowStockItems.length,
        items: lowStockItems,
      },
      recent_activity: recentActivity,
      recent_orders: recentOrders,
    });
  } catch (error) {
    console.error("Dashboard Error:", error);
    res.status(500).json({ message: "Server error loading dashboard" });
  }
};
