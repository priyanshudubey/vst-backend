/**
 * Role-Based Access Control (RBAC) Middleware
 * @param {Array<string>} allowedRoles - List of roles allowed to access the route
 */
const authorize = (allowedRoles) => {
  return (req, res, next) => {
    // 1. Safety Check: Ensure authMiddleware ran first
    if (!req.user) {
      return res
        .status(401)
        .json({ message: "Unauthorized: User not authenticated" });
    }

    // 2. Role Check
    // If the user's role is NOT in the allowed list...
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Forbidden: You are logged in as ${req.user.role}, but this action requires one of: ${allowedRoles.join(", ")}`,
      });
    }

    // 3. Access Granted
    next();
  };
};

module.exports = authorize;
