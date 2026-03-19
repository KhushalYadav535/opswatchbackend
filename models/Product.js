import mongoose from 'mongoose';

const endpointSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  path: {
    type: String,
    required: true,
    trim: true
  },
  method: {
    type: String,
    enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    default: 'GET'
  },
  expectedStatus: {
    type: Number,
    default: 200
  },
  responseTimeThreshold: {
    type: Number,
    default: 5000
  }
});

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  baseUrl: {
    type: String,
    required: true,
    trim: true
  },
  endpoints: [endpointSchema],
  checkIntervalMinutes: {
    type: Number,
    default: 60,
    min: 1
  },
  alertEmails: [{
    type: String,
    trim: true,
    lowercase: true
  }],
  isActive: {
    type: Boolean,
    default: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  lastChecked: {
    status: {
      type: String,
      enum: ['up', 'down', 'slow', 'unknown'],
      default: 'unknown'
    },
    timestamp: Date,
    summary: {
      total: Number,
      up: Number,
      down: Number,
      slow: Number
    }
  },
  uptime: {
    last24h: {
      type: Number,
      default: 100
    },
    last7d: {
      type: Number,
      default: 100
    },
    last30d: {
      type: Number,
      default: 100
    }
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

productSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

productSchema.methods.getFullEndpointUrl = function(endpoint) {
  const baseUrl = this.baseUrl.endsWith('/') ? this.baseUrl.slice(0, -1) : this.baseUrl;
  const path = endpoint.path.startsWith('/') ? endpoint.path : `/${endpoint.path}`;
  return `${baseUrl}${path}`;
};

productSchema.methods.getCurrentStatus = function() {
  if (!this.lastChecked || !this.lastChecked.summary) {
    return 'unknown';
  }
  
  const { down, slow } = this.lastChecked.summary;
  if (down > 0) return 'down';
  if (slow > 0) return 'slow';
  return 'up';
};

export default mongoose.model('Product', productSchema);
