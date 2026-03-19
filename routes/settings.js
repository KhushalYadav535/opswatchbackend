import express from 'express';
import { authenticateToken, requireRole } from '../middleware/auth.js';
import emailService from '../services/emailService.js';

const router = express.Router();

router.get('/', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const settings = {
      smtp: {
        host: process.env.SMTP_HOST,
        port: process.env.SMTP_PORT,
        user: process.env.SMTP_USER,
        from: process.env.SMTP_FROM
      },
      monitoring: {
        defaultCheckInterval: parseInt(process.env.DEFAULT_CHECK_INTERVAL) || 60,
        alertCooldownMinutes: parseInt(process.env.ALERT_COOLDOWN_MINUTES) || 30
      },
      app: {
        name: 'Monitoring System',
        url: process.env.FRONTEND_URL,
        timezone: 'Asia/Kolkata'
      }
    };

    res.json({
      success: true,
      data: { settings }
    });
  } catch (error) {
    console.error('Get settings error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch settings' 
    });
  }
});

router.put('/', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { smtp, monitoring, app } = req.body;
    
    if (smtp) {
      if (smtp.host) process.env.SMTP_HOST = smtp.host;
      if (smtp.port) process.env.SMTP_PORT = smtp.port.toString();
      if (smtp.user) process.env.SMTP_USER = smtp.user;
      if (smtp.from) process.env.SMTP_FROM = smtp.from;
    }
    
    if (monitoring) {
      if (monitoring.defaultCheckInterval) {
        process.env.DEFAULT_CHECK_INTERVAL = monitoring.defaultCheckInterval.toString();
      }
      if (monitoring.alertCooldownMinutes) {
        process.env.ALERT_COOLDOWN_MINUTES = monitoring.alertCooldownMinutes.toString();
      }
    }
    
    if (app) {
      if (app.name) process.env.APP_NAME = app.name;
      if (app.url) process.env.FRONTEND_URL = app.url;
    }

    res.json({
      success: true,
      message: 'Settings updated successfully'
    });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to update settings' 
    });
  }
});

router.post('/test-email', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const { testEmail } = req.body;
    
    if (!testEmail) {
      return res.status(400).json({ 
        success: false, 
        error: 'Test email is required' 
      });
    }

    await emailService.testEmailConfiguration(testEmail);

    res.json({
      success: true,
      message: 'Test email sent successfully'
    });
  } catch (error) {
    console.error('Test email error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to send test email: ' + error.message 
    });
  }
});

router.get('/system-info', authenticateToken, requireRole(['admin']), async (req, res) => {
  try {
    const Product = require('../models/Product.js').default;
    const Alert = require('../models/Alert.js').default;
    const HealthLog = require('../models/HealthLog.js').default;
    const User = require('../models/User.js').default;
    const healthCheckScheduler = require('../services/healthCheckScheduler.js').default;

    const systemInfo = {
      database: {
        products: await Product.countDocuments(),
        alerts: await Alert.countDocuments(),
        healthLogs: await HealthLog.countDocuments(),
        users: await User.countDocuments()
      },
      scheduler: {
        isRunning: healthCheckScheduler.isSchedulerRunning(),
        scheduledProducts: healthCheckScheduler.getScheduledProducts().length
      },
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      nodeVersion: process.version,
      platform: process.platform
    };

    res.json({
      success: true,
      data: { systemInfo }
    });
  } catch (error) {
    console.error('Get system info error:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch system information' 
    });
  }
});

export default router;
