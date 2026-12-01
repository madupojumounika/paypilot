import { Router } from 'express';
import mongoose from 'mongoose';
import AuditEvent from '../models/AuditEvent.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const events = await AuditEvent.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(200).lean();
    return res.json({ events });
  } catch (error) { return next(error); }
});

router.delete('/', async (req, res, next) => {
  try {
    const { all, ids } = req.body || {};
    if (all === true) {
      const result = await AuditEvent.deleteMany({ userId: req.userId });
      return res.json({ deletedCount: result.deletedCount || 0 });
    }
    if (Array.isArray(ids) && ids.length > 0) {
      const validIds = ids.filter(id => mongoose.isValidObjectId(id));
      if (!validIds.length) return res.status(400).json({ error: 'No valid decision trail IDs were provided.' });
      const result = await AuditEvent.deleteMany({ _id: { $in: validIds }, userId: req.userId });
      return res.json({ deletedCount: result.deletedCount || 0 });
    }
    return res.status(400).json({ error: 'Select items to delete or choose clear all.' });
  } catch (error) { return next(error); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid decision trail ID.' });
    const result = await AuditEvent.deleteOne({ _id: req.params.id, userId: req.userId });
    if (!result.deletedCount) return res.status(404).json({ error: 'Decision trail record not found.' });
    return res.json({ deletedCount: result.deletedCount });
  } catch (error) { return next(error); }
});

export default router;
