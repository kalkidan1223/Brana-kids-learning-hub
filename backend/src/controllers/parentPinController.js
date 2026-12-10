const bcrypt = require('bcrypt');
const { query } = require('../config/db');
const { signParentPinApprovalToken } = require('../utils/jwt');

const SALT_ROUNDS = 12;

async function getPinStatus(req, res, next) {
  try {
    const { rows } = await query(
      'SELECT parental_pin_hash IS NOT NULL AS is_set FROM parents WHERE user_id = $1',
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Parent profile not found' });
    return res.json({ is_set: rows[0].is_set });
  } catch (error) {
    return next(error);
  }
}

async function setPin(req, res, next) {
  try {
    const { pin, current_pin } = req.body || {};
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
      return res.status(400).json({ error: 'Parent PIN must contain exactly six digits' });
    }

    const { rows } = await query(
      'SELECT id, parental_pin_hash FROM parents WHERE user_id = $1',
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Parent profile not found' });

    const parent = rows[0];
    if (parent.parental_pin_hash) {
      if (typeof current_pin !== 'string' || !(await bcrypt.compare(current_pin, parent.parental_pin_hash))) {
        return res.status(403).json({ error: 'Current parent PIN is incorrect' });
      }
    }

    const pinHash = await bcrypt.hash(pin, SALT_ROUNDS);
    await query('UPDATE parents SET parental_pin_hash = $1 WHERE id = $2', [pinHash, parent.id]);
    return res.json({ message: 'Parent PIN saved', is_set: true });
  } catch (error) {
    return next(error);
  }
}

async function verifyPin(req, res, next) {
  try {
    const { pin, action } = req.body || {};
    const allowedActions = ['logout', 'account', 'return-to-parent'];
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
      return res.status(400).json({ error: 'Enter the six-digit parent PIN' });
    }
    if (!allowedActions.includes(action)) {
      return res.status(400).json({ error: 'Invalid parent approval action' });
    }

    let rows;
    let childId;
    if (req.user.role === 'parent') {
      childId = req.headers['x-child-id'];
      if (typeof childId !== 'string' || !/^\d+$/.test(childId)) {
        return res.status(400).json({ error: 'Select a child before requesting parent approval' });
      }
      ({ rows } = await query(
        `SELECT p.parental_pin_hash, s.id AS child_id
         FROM parents p
         JOIN students s ON s.parent_id = p.id
         WHERE p.user_id = $1 AND s.id = $2 AND s.is_active = TRUE`,
        [req.user.id, childId]
      ));
    } else {
      ({ rows } = await query(
        `SELECT p.parental_pin_hash, s.id AS child_id
         FROM students s
         JOIN parents p ON p.id = s.parent_id
         WHERE s.user_id = $1 AND s.is_active = TRUE`,
        [req.user.id]
      ));
      childId = rows[0]?.child_id;
    }

    const pinHash = rows[0]?.parental_pin_hash;
    if (!pinHash) {
      return res.status(409).json({ error: 'Ask your parent to set a PIN in their account settings', code: 'PARENT_PIN_NOT_SET' });
    }

    if (!(await bcrypt.compare(pin, pinHash))) {
      return res.status(403).json({ error: 'The parent PIN is incorrect' });
    }

    return res.json({
      approval_token: signParentPinApprovalToken(req.user.id, action, req.user.role === 'parent' ? childId : undefined),
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getPinStatus, setPin, verifyPin };
