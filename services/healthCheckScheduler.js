import cron from 'node-cron';
import axios from 'axios';
import Product from '../models/Product.js';
import HealthLog from '../models/HealthLog.js';
import Alert from '../models/Alert.js';
import emailService from './emailService.js';

class HealthCheckScheduler {
  constructor() {
    this.scheduledJobs = new Map();
    this.isRunning = false;
  }

  async start() {
    if (this.isRunning) {
      console.log('Health check scheduler is already running');
      return;
    }

    console.log('Starting health check scheduler...');
    this.isRunning = true;

    try {
      await this.scheduleAllProducts();
      console.log('Health check scheduler started successfully');
    } catch (error) {
      console.error('Failed to start health check scheduler:', error);
      this.isRunning = false;
    }
  }

  async stop() {
    console.log('Stopping health check scheduler...');
    this.isRunning = false;

    this.scheduledJobs.forEach((job, productId) => {
      job.stop();
      console.log(`Stopped health checks for product: ${productId}`);
    });

    this.scheduledJobs.clear();
    console.log('Health check scheduler stopped');
  }

  async scheduleAllProducts() {
    const products = await Product.find({ isActive: true });
    
    for (const product of products) {
      await this.scheduleProduct(product);
    }
    
    console.log(`Scheduled health checks for ${products.length} products`);
  }

  async scheduleProduct(product) {
    const productId = product._id.toString();
    
    if (this.scheduledJobs.has(productId)) {
      this.scheduledJobs.get(productId).stop();
    }

    const intervalMinutes = product.checkIntervalMinutes || 60;
    const cronExpression = this.convertMinutesToCron(intervalMinutes);
    
    const job = cron.schedule(cronExpression, async () => {
      await this.performHealthCheck(product);
    }, {
      scheduled: false,
      timezone: 'Asia/Kolkata'
    });

    job.start();
    this.scheduledJobs.set(productId, job);
    
    console.log(`Scheduled health checks for product "${product.name}" (${productId}) - every ${intervalMinutes} minutes`);
  }

  async unscheduleProduct(productId) {
    const productIdStr = productId.toString();
    
    if (this.scheduledJobs.has(productIdStr)) {
      this.scheduledJobs.get(productIdStr).stop();
      this.scheduledJobs.delete(productIdStr);
      console.log(`Unscheduled health checks for product: ${productIdStr}`);
    }
  }

  async rescheduleProduct(product) {
    await this.unscheduleProduct(product._id);
    if (product.isActive) {
      await this.scheduleProduct(product);
    }
  }

  async performHealthCheck(product) {
    const startTime = Date.now();
    const results = [];
    
    console.log(`Performing health check for product: ${product.name}`);

    for (const endpoint of product.endpoints) {
      try {
        const result = await this.checkEndpoint(product, endpoint);
        results.push(result);
        
        await this.saveHealthLog(product._id, endpoint, result);
        
        if (result.status === 'down' || result.status === 'slow') {
          await this.handleAlert(product, endpoint, result);
        }
        
      } catch (error) {
        console.error(`Error checking endpoint ${endpoint.name} for product ${product.name}:`, error);
        
        const errorResult = {
          status: 'down',
          statusCode: 0,
          responseTimeMs: 0,
          errorMessage: error.message
        };
        
        results.push(errorResult);
        await this.saveHealthLog(product._id, endpoint, errorResult);
        await this.handleAlert(product, endpoint, errorResult);
      }
    }

    const summary = this.calculateSummary(results);
    await this.updateProductLastChecked(product._id, summary);
    
    const duration = Date.now() - startTime;
    console.log(`Health check completed for ${product.name} in ${duration}ms - Summary:`, summary);
  }

  async checkEndpoint(product, endpoint) {
    const url = product.getFullEndpointUrl(endpoint);
    const startTime = Date.now();
    
    try {
      const response = await axios({
        method: endpoint.method,
        url: url,
        timeout: 10000,
        validateStatus: () => true
      });
      
      const responseTime = Date.now() - startTime;
      const expectedStatus = endpoint.expectedStatus || 200;
      const responseTimeThreshold = endpoint.responseTimeThreshold || 5000;
      
      let status = 'up';
      let errorMessage = null;
      
      if (response.status !== expectedStatus) {
        status = 'down';
        errorMessage = `Expected status ${expectedStatus}, got ${response.status}`;
      } else if (responseTime > responseTimeThreshold) {
        status = 'slow';
        errorMessage = `Response time ${responseTime}ms exceeds threshold ${responseTimeThreshold}ms`;
      }
      
      return {
        status,
        statusCode: response.status,
        responseTimeMs: responseTime,
        errorMessage
      };
      
    } catch (error) {
      const responseTime = Date.now() - startTime;
      
      return {
        status: 'down',
        statusCode: 0,
        responseTimeMs: responseTime,
        errorMessage: error.message || 'Connection failed'
      };
    }
  }

  async saveHealthLog(productId, endpoint, result) {
    const healthLog = new HealthLog({
      productId,
      endpoint: {
        name: endpoint.name,
        path: endpoint.path,
        method: endpoint.method
      },
      status: result.status,
      statusCode: result.statusCode,
      responseTimeMs: result.responseTimeMs,
      errorMessage: result.errorMessage,
      checkedAt: new Date()
    });

    await healthLog.save();
  }

  async handleAlert(product, endpoint, result) {
    const cooldownMinutes = parseInt(process.env.ALERT_COOLDOWN_MINUTES) || 30;
    const cooldownTime = new Date(Date.now() - cooldownMinutes * 60 * 1000);
    
    const recentAlert = await Alert.findOne({
      productId: product._id,
      'endpoint.path': endpoint.path,
      alertType: result.status,
      createdAt: { $gte: cooldownTime }
    });

    if (recentAlert) {
      console.log(`Alert cooldown active for ${product.name} - ${endpoint.name}`);
      return;
    }

    const alertType = result.status === 'slow' ? 'slow' : 'down';
    const recipients = [...product.alertEmails];
    
    if (recipients.length === 0) {
      console.log(`No alert recipients configured for product: ${product.name}`);
      return;
    }

    const alert = new Alert({
      productId: product._id,
      endpoint: {
        name: endpoint.name,
        path: endpoint.path,
        method: endpoint.method
      },
      alertType,
      message: `${product.name} - ${endpoint.name} is ${alertType.toUpperCase()}: ${result.errorMessage || 'Unknown error'}`,
      sentTo: recipients,
      metadata: {
        responseTimeMs: result.responseTimeMs,
        statusCode: result.statusCode,
        errorMessage: result.errorMessage
      }
    });

    await alert.save();

    try {
      await emailService.sendAlertEmail({
        productId: product._id,
        productName: product.name,
        endpoint,
        alertType,
        errorMessage: result.errorMessage,
        statusCode: result.statusCode,
        responseTimeMs: result.responseTimeMs,
        timestamp: new Date(),
        recipients
      });
      
      console.log(`Alert sent for ${product.name} - ${endpoint.name}`);
    } catch (error) {
      console.error(`Failed to send alert email for ${product.name}:`, error);
    }
  }

  async updateProductLastChecked(productId, summary) {
    await Product.findByIdAndUpdate(productId, {
      'lastChecked.status': summary.down > 0 ? 'down' : summary.slow > 0 ? 'slow' : 'up',
      'lastChecked.timestamp': new Date(),
      'lastChecked.summary': summary
    });
  }

  calculateSummary(results) {
    const summary = {
      total: results.length,
      up: 0,
      down: 0,
      slow: 0
    };

    results.forEach(result => {
      summary[result.status]++;
    });

    return summary;
  }

  convertMinutesToCron(minutes) {
    if (minutes < 1) return '* * * * *';
    if (minutes < 60) return `*/${minutes} * * * *`;
    
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    
    if (remainingMinutes === 0) {
      return `0 */${hours} * * *`;
    } else {
      return `*/${remainingMinutes} */${hours} * * *`;
    }
  }

  async checkProductNow(productId) {
    try {
      const product = await Product.findById(productId);
      if (!product) {
        throw new Error('Product not found');
      }

      await this.performHealthCheck(product);
      return { success: true, message: 'Health check completed' };
    } catch (error) {
      console.error(`Manual health check failed for product ${productId}:`, error);
      throw error;
    }
  }

  getScheduledProducts() {
    return Array.from(this.scheduledJobs.keys());
  }

  isSchedulerRunning() {
    return this.isRunning;
  }
}

export default new HealthCheckScheduler();
