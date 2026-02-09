const db = require("../config/db");
const bcrypt = require("bcryptjs");

// --- 1. LIST ALL USERS ---
exports.getAllUsers = async (req, res) => {
  try {
    // Select everything EXCEPT the password hash
    const [users] = await db.query(
      "SELECT id, name, username, role, created_at FROM users ORDER BY created_at DESC",
    );
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: "Server error fetching users" });
  }
};

// --- 2. CREATE NEW USER (Admin Only) ---
exports.createUser = async (req, res) => {
  const { name, username, password, role } = req.body;

  // Simple Validation
  if (!name || !username || !password || !role) {
    return res.status(400).json({ message: "All fields are required" });
  }

  try {
    // Check if username exists
    const [existing] = await db.query(
      "SELECT id FROM users WHERE username = ?",
      [username],
    );
    if (existing.length > 0) {
      return res.status(400).json({ message: "Username already taken" });
    }

    // Hash Password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Insert into DB
    await db.query(
      "INSERT INTO users (name, username, password_hash, role) VALUES (?, ?, ?, ?)",
      [name, username, hashedPassword, role],
    );

    res.status(201).json({ message: "User created successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error creating user" });
  }
};

// --- 3. DELETE USER ---
exports.deleteUser = async (req, res) => {
  const { id } = req.params;

  // Prevent Admin from deleting themselves
  if (parseInt(id) === req.user.id) {
    return res
      .status(400)
      .json({ message: "You cannot delete your own account!" });
  }

  try {
    await db.query("DELETE FROM users WHERE id = ?", [id]);
    res.json({ message: "User deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error deleting user" });
  }
};
