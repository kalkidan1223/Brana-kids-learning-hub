const { verifyParentPinApprovalToken } = require('../utils/jwt');

function requireParentPinApproval(action, roles = ['student']) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) return next();

    const token = req.headers['x-parent-pin-approval'];
    if (typeof token !== 'string') {
      return res.status(403).json({ error: 'Parent approval is required', code: 'PARENT_APPROVAL_REQUIRED' });
    }

    try {
      const approval = verifyParentPinApprovalToken(token);
      if (
        approval.sub !== String(req.user.id) ||
        approval.purpose !== 'parent-pin-approval' ||
        approval.action !== action ||
        (req.user.role === 'parent' && approval.child_id !== String(req.headers['x-child-id'] || ''))
      ) {
        return res.status(403).json({ error: 'Parent approval is required', code: 'PARENT_APPROVAL_REQUIRED' });
      }
    } catch (error) {
      return res.status(403).json({ error: 'Parent approval has expired', code: 'PARENT_APPROVAL_EXPIRED' });
    }

    return next();
  };
}

module.exports = { requireParentPinApproval };
