import mongoose from 'mongoose';

const alertSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  endpoint: {
    name: {
      type: String,
      required: true
    },
    path: {
      type: String,
      required: true
    },
    method: {
      type: String,
      required: true
    }
  },
  alertType: {
    type: String,
    enum: ['down', 'slow', 'error'],
    required: true
  },
  message: {
    type: String,
    required: true,
    trim: true
  },
  sentTo: [{
    type: String,
    trim: true,
    lowercase: true
  }],
  sentAt: {
    type: Date,
    default: Date.now
  },
  isResolved: {
    type: Boolean,
    default: false
  },
  resolvedAt: Date,
  resolvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  metadata: {
    responseTimeMs: Number,
    statusCode: Number,
    errorMessage: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

alertSchema.index({ productId: 1, createdAt: -1 });
alertSchema.index({ 'endpoint.path': 1, alertType: 1, createdAt: -1 });
alertSchema.index({ isResolved: 1, createdAt: -1 });

export default mongoose.model('Alert', alertSchema);
