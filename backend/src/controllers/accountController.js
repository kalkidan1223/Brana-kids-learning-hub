const bcrypt = require('bcrypt');
const fs = require('fs');
const { query } = require('../config/db');
const { profileImageUpload } = require('../middleware/upload');

async function changePassword(req, res, next) {
  try {
    const { current_password, new_password, confirm_password } = req.body || {};
    if (![current_password, new_password, confirm_password].every(value => typeof value === 'string' && value.length)) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (new_password !== confirm_password) {
      return res.status(400).json({ error: 'New password and confirm password do not match' });
    }
    if (new_password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    const userResult = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!userResult.rows.length) return res.status(404).json({ error: 'User not found' });
    if (!userResult.rows[0].password_hash) {
      return res.status(400).json({ error: 'This account has no password. Use password reset to set one.' });
    }

    const matches = await bcrypt.compare(current_password, userResult.rows[0].password_hash);
    if (!matches) return res.status(400).json({ error: 'Current password is incorrect' });

    const passwordHash = await bcrypt.hash(new_password, 12);
    await query(
      'UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2',
      [passwordHash, req.user.id]
    );
    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    next(err);
  }
}

function uploadProfileImage(req, res, next) {
  profileImageUpload.single('file')(req, res, async err => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE'
        ? 'Profile image must be 5 MB or smaller'
        : err.code === 'FILE_TYPE_NOT_ALLOWED'
          ? err.message
          : err.message || 'Profile image upload failed';
      return res.status(400).json({ error: message });
    }
    if (!req.file) return res.status(400).json({ error: 'Choose a profile image to upload' });

    try {
      const imageUrl = `/uploads/profiles/${req.file.filename}`;
      const { rows } = await query(
        'UPDATE users SET profile_image_url = $1, updated_at = now() WHERE id = $2 RETURNING profile_image_url',
        [imageUrl, req.user.id]
      );
      if (!rows.length) {
        removeUploadedFile(req.file.path);
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({ profile_image_url: rows[0].profile_image_url });
    } catch (uploadErr) {
      removeUploadedFile(req.file.path);
      next(uploadErr);
    }
  });
}

function removeUploadedFile(filePath) {
  fs.unlink(filePath, err => {
    if (err) console.error('Failed to remove unused profile image:', err);
  });
}

module.exports = { changePassword, uploadProfileImage };
