import mongoose from 'mongoose';

const healthLogSchema = new mongoose.Schema({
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
  status: {
    type: String,
    enum: ['up', 'down', 'slow'],
    required: true
  },
  statusCode: {
    type: Number,
    required: true
  },
  responseTimeMs: {
    type: Number,
    required: true
  },
  errorMessage: {
    type: String,
    trim: true
  },
  checkedAt: {
    type: Date,
    default: Date.now
  }
});

healthLogSchema.index({ productId: 1, checkedAt: -1 });
healthLogSchema.index({ 'endpoint.path': 1, checkedAt: -1 });

export default mongoose.model('HealthLog', healthLogSchema);
