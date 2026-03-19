import express from 'express';
import Alert from '../models/Alert.js';
import Product from '../models/Product.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      productId, 
      from, 
      to, 
      alertType,
      isResolved 
    } = req.query;
    
    let query = {};
    
    if (productId) {
      query.productId = productId;
    }
    
    if (alertType) {
      query.alertType = alertType;
    }
    
    if (isResolved !== undefined) {
      query.isResolved = isResolved === 'true';
    }
    
    if (from || to) {
      query.createdAt = {};
      if (from) {
        query.createdAt.$gte = new Date(from);
      }
      if (to) {
        query.createdAt.$lte = new Date(to);
      }
    }

    const alerts = await Alert.find(query)
      .populate('productId', 'name')
      .populate('resolvedBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Alert.countDocuments(query);

    res.json({
      success: true,
      data: {
        alerts,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  } catch (error) {
    console.error('Get alerts error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch alerts' 
    });
  }
});

router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id)
      .populate('productId', 'name baseUrl')
      .populate('resolvedBy', 'name email');

    if (!alert) {
      return res.status(404).json({ 
        success: false, 
        error: 'Alert not found' 
      });
    }

    res.json({
      success: true,
      data: { alert }
    });
  } catch (error) {
    console.error('Get alert error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch alert' 
    });
  }
});

router.patch('/:id/resolve', authenticateToken, async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) {
      return res.status(404).json({ 
        success: false, 
        error: 'Alert not found' 
      });
    }

    if (alert.isResolved) {
      return res.status(400).json({ 
        success: false, 
        error: 'Alert is already resolved' 
      });
    }

    alert.isResolved = true;
    alert.resolvedAt = new Date();
    alert.resolvedBy = req.user._id;

    await alert.save();
    await alert.populate('productId', 'name');
    await alert.populate('resolvedBy', 'name email');

    res.json({
      success: true,
      message: 'Alert resolved successfully',
      data: { alert }
    });
  } catch (error) {
    console.error('Resolve alert error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to resolve alert' 
    });
  }
});

router.delete('/:id', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) {
      return res.status(404).json({ 
        success: false, 
        error: 'Alert not found' 
      });
    }

    await Alert.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Alert deleted successfully'
    });
  } catch (error) {
    console.error('Delete alert error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to delete alert' 
    });
  }
});

router.get('/stats/summary', authenticateToken, async (req, res) => {
  try {
    const { productId, timeframe = '24h' } = req.query;
    
    let matchQuery = {};
    if (productId) {
      matchQuery.productId = productId;
    }
    
    const timeFrames = {
      '1h': 1,
      '24h': 24,
      '7d': 24 * 7,
      '30d': 24 * 30
    };
    
    const hours = timeFrames[timeframe] || 24;
    const startDate = new Date(Date.now() - hours * 60 * 60 * 1000);
    
    matchQuery.createdAt = { $gte: startDate };

    const stats = await Alert.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          resolved: {
            $sum: { $cond: ['$isResolved', 1, 0] }
          },
          unresolved: {
            $sum: { $cond: ['$isResolved', 0, 1] }
          },
          down: {
            $sum: { $cond: [{ $eq: ['$alertType', 'down'] }, 1, 0] }
          },
          slow: {
            $sum: { $cond: [{ $eq: ['$alertType', 'slow'] }, 1, 0] }
          },
          error: {
            $sum: { $cond: [{ $eq: ['$alertType', 'error'] }, 1, 0] }
          }
        }
      }
    ]);

    const result = stats[0] || {
      total: 0,
      resolved: 0,
      unresolved: 0,
      down: 0,
      slow: 0,
      error: 0
    };

    res.json({
      success: true,
      data: { stats: result }
    });
  } catch (error) {
    console.error('Get alert stats error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch alert statistics' 
    });
  }
});

export default router;
