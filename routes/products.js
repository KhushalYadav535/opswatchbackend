import express from 'express';
import Product from '../models/Product.js';
import HealthLog from '../models/HealthLog.js';
import { authenticateToken, requireRole } from '../middleware/auth.js';
import healthCheckScheduler from '../services/healthCheckScheduler.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 20, search, status } = req.query;
    
    let query = {};
    
    if (search) {
      query.name = { $regex: search, $options: 'i' };
    }
    
    if (status) {
      query['lastChecked.status'] = status;
    }

    const products = await Product.find(query)
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Product.countDocuments(query);

    res.json({
      success: true,
      data: {
        products,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch products' 
    });
  }
});

router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id)
      .populate('createdBy', 'name email');

    if (!product) {
      return res.status(404).json({ 
        success: false, 
        error: 'Product not found' 
      });
    }

    if (req.user.role !== 'admin' && product.createdBy._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied' 
      });
    }

    res.json({
      success: true,
      data: { product }
    });
  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch product' 
    });
  }
});

router.post('/', authenticateToken, requireRole(['admin', 'editor']), async (req, res) => {
  try {
    const { name, description, baseUrl, endpoints, alertEmails, checkIntervalMinutes } = req.body;

    if (!name || !baseUrl) {
      return res.status(400).json({ 
        success: false, 
        error: 'Name and base URL are required' 
      });
    }

    if (!Array.isArray(endpoints) || endpoints.length === 0) {
      return res.status(400).json({ 
        success: false, 
        error: 'At least one endpoint is required' 
      });
    }

    const product = new Product({
      name,
      description,
      baseUrl,
      endpoints,
      alertEmails: alertEmails || [],
      checkIntervalMinutes: checkIntervalMinutes || 60,
      createdBy: req.user._id
    });

    await product.save();
    await product.populate('createdBy', 'name email');

    if (product.isActive) {
      await healthCheckScheduler.scheduleProduct(product);
    }

    res.status(201).json({
      success: true,
      data: { product }
    });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to create product' 
    });
  }
});

router.put('/:id', authenticateToken, requireRole(['admin', 'editor']), async (req, res) => {
  try {
    const { name, description, baseUrl, endpoints, alertEmails, checkIntervalMinutes, isActive } = req.body;

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ 
        success: false, 
        error: 'Product not found' 
      });
    }

    if (req.user.role !== 'admin' && product.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied' 
      });
    }

    if (name) product.name = name;
    if (description !== undefined) product.description = description;
    if (baseUrl) product.baseUrl = baseUrl;
    if (endpoints) product.endpoints = endpoints;
    if (alertEmails) product.alertEmails = alertEmails;
    if (checkIntervalMinutes) product.checkIntervalMinutes = checkIntervalMinutes;
    if (isActive !== undefined) product.isActive = isActive;

    await product.save();
    await product.populate('createdBy', 'name email');

    await healthCheckScheduler.rescheduleProduct(product);

    res.json({
      success: true,
      data: { product }
    });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to update product' 
    });
  }
});

router.delete('/:id', authenticateToken, requireRole(['admin', 'editor']), async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ 
        success: false, 
        error: 'Product not found' 
      });
    }

    if (req.user.role !== 'admin' && product.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied' 
      });
    }

    product.isActive = false;
    await product.save();

    await healthCheckScheduler.unscheduleProduct(product._id);

    res.json({
      success: true,
      message: 'Product deactivated successfully'
    });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to delete product' 
    });
  }
});

router.post('/:id/check-now', authenticateToken, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ 
        success: false, 
        error: 'Product not found' 
      });
    }

    if (req.user.role !== 'admin' && product.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied' 
      });
    }

    await healthCheckScheduler.checkProductNow(req.params.id);

    res.json({
      success: true,
      message: 'Health check initiated'
    });
  } catch (error) {
    console.error('Check product error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to initiate health check' 
    });
  }
});

router.get('/:id/health-logs', authenticateToken, async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ 
        success: false, 
        error: 'Product not found' 
      });
    }

    if (req.user.role !== 'admin' && product.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied' 
      });
    }

    const logs = await HealthLog.find({ productId: req.params.id })
      .sort({ checkedAt: -1 })
      .limit(parseInt(limit));

    res.json({
      success: true,
      data: { logs }
    });
  } catch (error) {
    console.error('Get health logs error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch health logs' 
    });
  }
});

export default router;
