const jwt = require('jsonwebtoken');

// Checks the login token
exports.auth = (req, res, next) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Login required' });
  }
};

// Checks the user's role (403 if not allowed)
exports.role = (...allowed) => (req, res, next) =>
  allowed.includes(req.user.role)
    ? next()
    : res.status(403).json({ error: 'Not allowed for your role' });
