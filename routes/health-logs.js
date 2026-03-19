import express from 'express';
import HealthLog from '../models/HealthLog.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const { productId, teamId, period = '24h', page = 1, limit = 50 } = req.query;
    
    let query = {};
    
    if (productId) {
      query.productId = productId;
    } else if (teamId) {
      const products = await Product.find({ teamId, isActive: true }).select('_id');
      query.productId = { $in: products.map(p => p._id) };
    } else if (req.user.teamId) {
      const products = await Product.find({ teamId: req.user.teamId, isActive: true }).select('_id');
      query.productId = { $in: products.map(p => p._id) };
    }

    const hours = period === '1h' ? 1 : period === '6h' ? 6 : period === '24h' ? 24 : period === '7d' ? 168 : 24;
    const startDate = new Date();
    startDate.setHours(startDate.getHours() - hours);

    query.checkedAt = { $gte: startDate };

    const logs = await HealthLog.find(query)
      .populate('productId', 'name url')
      .sort({ checkedAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await HealthLog.countDocuments(query);

    res.json({
      logs,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get health logs error:', error);
    res.status(500).json({ error: 'Failed to fetch health logs' });
  }
});

router.get('/stats', authenticateToken, async (req, res) => {
  try {
    const { productId, teamId, period = '24h' } = req.query;
    
    let query = {};
    
    if (productId) {
      query.productId = productId;
    } else if (teamId) {
      const products = await Product.find({ teamId, isActive: true }).select('_id');
      query.productId = { $in: products.map(p => p._id) };
    } else if (req.user.teamId) {
      const products = await Product.find({ teamId: req.user.teamId, isActive: true }).select('_id');
      query.productId = { $in: products.map(p => p._id) };
    }

    const hours = period === '1h' ? 1 : period === '6h' ? 6 : period === '24h' ? 24 : period === '7d' ? 168 : 24;
    const startDate = new Date();
    startDate.setHours(startDate.getHours() - hours);

    query.checkedAt = { $gte: startDate };

    const stats = await HealthLog.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$productId',
          totalChecks: { $sum: 1 },
          upChecks: {
            $sum: {
              $cond: [{ $eq: ['$status', 'up'] }, 1, 0]
            }
          },
          downChecks: {
            $sum: {
              $cond: [{ $eq: ['$status', 'down'] }, 1, 0]
            }
          },
          avgResponseTime: { $avg: '$responseTime' },
          minResponseTime: { $min: '$responseTime' },
          maxResponseTime: { $max: '$responseTime' }
        }
      },
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: '_id',
          as: 'product'
        }
      },
      {
        $unwind: '$product'
      },
      {
        $project: {
          productId: '$_id',
          productName: '$product.name',
          productUrl: '$product.url',
          totalChecks: 1,
          upChecks: 1,
          downChecks: 1,
          uptimePercentage: {
            $multiply: [
              {
                $divide: ['$upChecks', '$totalChecks']
              },
              100
            ]
          },
          avgResponseTime: { $round: ['$avgResponseTime', 2] },
          minResponseTime: 1,
          maxResponseTime: 1
        }
      }
    ]);

    res.json(stats);
  } catch (error) {
    console.error('Get health stats error:', error);
    res.status(500).json({ error: 'Failed to fetch health stats' });
  }
});

router.get('/timeline/:productId', authenticateToken, async (req, res) => {
  try {
    const { productId } = req.params;
    const { period = '24h' } = req.query;

    const hours = period === '1h' ? 1 : period === '6h' ? 6 : period === '24h' ? 24 : period === '7d' ? 168 : 24;
    const startDate = new Date();
    startDate.setHours(startDate.getHours() - hours);

    const logs = await HealthLog.find({
      productId,
      checkedAt: { $gte: startDate }
    })
    .sort({ checkedAt: 1 })
    .limit(1000);

    res.json(logs);
  } catch (error) {
    console.error('Get health timeline error:', error);
    res.status(500).json({ error: 'Failed to fetch health timeline' });
  }
});

export default router;
