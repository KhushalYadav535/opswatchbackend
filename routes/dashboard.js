import express from 'express';
import Product from '../models/Product.js';
import Alert from '../models/Alert.js';
import HealthLog from '../models/HealthLog.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

router.get('/overview', authenticateToken, async (req, res) => {
  try {
    const totalProducts = await Product.countDocuments({ isActive: true });
    
    const products = await Product.find({ isActive: true })
      .select('lastChecked.status lastChecked.summary');
    
    let upProducts = 0;
    let downProducts = 0;
    let slowProducts = 0;
    
    products.forEach(product => {
      const status = product.getCurrentStatus();
      if (status === 'up') upProducts++;
      else if (status === 'down') downProducts++;
      else if (status === 'slow') slowProducts++;
    });

    const openAlerts = await Alert.countDocuments({ isResolved: false });
    const criticalAlerts = await Alert.countDocuments({ 
      isResolved: false, 
      alertType: 'down' 
    });

    const recentAlerts = await Alert.find({ isResolved: false })
      .populate('productId', 'name')
      .sort({ createdAt: -1 })
      .limit(5);

    const uptimePercentage = totalProducts > 0 ? 
      ((upProducts / totalProducts) * 100).toFixed(2) : 100;

    res.json({
      success: true,
      data: {
        overview: {
          totalProducts,
          upProducts,
          downProducts,
          slowProducts,
          openAlerts,
          criticalAlerts,
          uptimePercentage: parseFloat(uptimePercentage)
        },
        recentAlerts
      }
    });
  } catch (error) {
    console.error('Dashboard overview error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch dashboard data' 
    });
  }
});

router.get('/products-status', authenticateToken, async (req, res) => {
  try {
    const products = await Product.find({ isActive: true })
      .select('name lastChecked status uptime createdAt')
      .populate('createdBy', 'name')
      .sort({ name: 1 });

    const productsWithStatus = products.map(product => ({
      id: product._id,
      name: product.name,
      status: product.getCurrentStatus(),
      lastChecked: product.lastChecked?.timestamp,
      uptime: product.uptime,
      createdBy: product.createdBy.name,
      createdAt: product.createdAt
    }));

    res.json({
      success: true,
      data: { products: productsWithStatus }
    });
  } catch (error) {
    console.error('Products status error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch products status' 
    });
  }
});

router.get('/response-times', authenticateToken, async (req, res) => {
  try {
    const { timeframe = '24h' } = req.query;
    
    const timeFrames = {
      '1h': 1,
      '6h': 6,
      '24h': 24,
      '7d': 24 * 7,
      '30d': 24 * 30
    };
    
    const hours = timeFrames[timeframe] || 24;
    const startDate = new Date(Date.now() - hours * 60 * 60 * 1000);

    const responseTimeData = await HealthLog.aggregate([
      {
        $match: {
          checkedAt: { $gte: startDate }
        }
      },
      {
        $group: {
          _id: {
            productId: '$productId',
            hour: { $dateToString: { format: '%Y-%m-%d %H:00', date: '$checkedAt' } }
          },
          avgResponseTime: { $avg: '$responseTimeMs' },
          maxResponseTime: { $max: '$responseTimeMs' },
          minResponseTime: { $min: '$responseTimeMs' },
          count: { $sum: 1 }
        }
      },
      {
        $lookup: {
          from: 'products',
          localField: '_id.productId',
          foreignField: '_id',
          as: 'product'
        }
      },
      {
        $unwind: '$product'
      },
      {
        $project: {
          productId: '$_id.productId',
          productName: '$product.name',
          hour: '$_id.hour',
          avgResponseTime: { $round: ['$avgResponseTime', 2] },
          maxResponseTime: '$maxResponseTime',
          minResponseTime: '$minResponseTime',
          count: '$count'
        }
      },
      {
        $sort: { productId: 1, hour: 1 }
      }
    ]);

    res.json({
      success: true,
      data: { responseTimeData }
    });
  } catch (error) {
    console.error('Response times error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch response time data' 
    });
  }
});

router.get('/uptime-trends', authenticateToken, async (req, res) => {
  try {
    const { timeframe = '7d' } = req.query;
    
    const timeFrames = {
      '24h': 24,
      '7d': 24 * 7,
      '30d': 24 * 30
    };
    
    const hours = timeFrames[timeframe] || 24 * 7;
    const startDate = new Date(Date.now() - hours * 60 * 60 * 1000);

    const uptimeTrends = await HealthLog.aggregate([
      {
        $match: {
          checkedAt: { $gte: startDate }
        }
      },
      {
        $group: {
          _id: {
            productId: '$productId',
            date: { $dateToString: { format: '%Y-%m-%d', date: '$checkedAt' } }
          },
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
          slowChecks: {
            $sum: {
              $cond: [{ $eq: ['$status', 'slow'] }, 1, 0]
            }
          }
        }
      },
      {
        $lookup: {
          from: 'products',
          localField: '_id.productId',
          foreignField: '_id',
          as: 'product'
        }
      },
      {
        $unwind: '$product'
      },
      {
        $project: {
          productId: '$_id.productId',
          productName: '$product.name',
          date: '$_id.date',
          totalChecks: '$totalChecks',
          upChecks: '$upChecks',
          downChecks: '$downChecks',
          slowChecks: '$slowChecks',
          uptimePercentage: {
            $multiply: [
              {
                $divide: ['$upChecks', '$totalChecks']
              },
              100
            ]
          }
        }
      },
      {
        $sort: { productId: 1, date: 1 }
      }
    ]);

    res.json({
      success: true,
      data: { uptimeTrends }
    });
  } catch (error) {
    console.error('Uptime trends error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch uptime trends' 
    });
  }
});

router.get('/alerts-trends', authenticateToken, async (req, res) => {
  try {
    const { timeframe = '7d' } = req.query;
    
    const timeFrames = {
      '24h': 24,
      '7d': 24 * 7,
      '30d': 24 * 30
    };
    
    const hours = timeFrames[timeframe] || 24 * 7;
    const startDate = new Date(Date.now() - hours * 60 * 60 * 1000);

    const alertsTrends = await Alert.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate }
        }
      },
      {
        $group: {
          _id: {
            date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            alertType: '$alertType'
          },
          count: { $sum: 1 }
        }
      },
      {
        $group: {
          _id: '$_id.date',
          alerts: {
            $push: {
              alertType: '$_id.alertType',
              count: '$count'
            }
          },
          total: { $sum: '$count' }
        }
      },
      {
        $sort: { _id: 1 }
      }
    ]);

    res.json({
      success: true,
      data: { alertsTrends }
    });
  } catch (error) {
    console.error('Alerts trends error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch alerts trends' 
    });
  }
});

export default router;
