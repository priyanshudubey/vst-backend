const jwt = require("jsonwebtoken");
const db = require("../config/db"); // Import your DB connection

module.exports = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  // 1. Check if token exists
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "No token, authorization denied" });
  }

  const token = authHeader.split(" ")[1];

  try {
    // 2. Verify Token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 3. FETCH FRESH USER DATA FROM DB (The Fix)
    // We query the DB to get the latest Role and Name.
    // If the user was deleted 5 minutes ago, this prevents them from acting.
    const [rows] = await db.query(
      "SELECT id, username, name, role FROM users WHERE id = ?",
      [decoded.id],
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: "User no longer exists" });
    }

    // 4. Attach full user object to request
    // Now req.user.role is guaranteed to be the latest from the DB
    req.user = rows[0];

    next();
  } catch (err) {
    console.error(err);
    res.status(401).json({ message: "Token is not valid" });
  }
};
