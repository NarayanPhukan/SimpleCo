const mongoose = require('mongoose');
const { getDBState } = require('../config/db');

const pendingCheckoutSchema = new mongoose.Schema(
  {
    draftId: { type: String, required: true, unique: true, index: true },
    razorpayOrderId: { type: String, default: '', index: true },
    razorpayPaymentId: { type: String, default: '', index: true },
    userEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    shippingMethod: { type: String, default: 'standard' },
    estimatedDelivery: { type: String, default: '' },
    shippingAddress: { type: mongoose.Schema.Types.Mixed, required: true },
    items: { type: [mongoose.Schema.Types.Mixed], required: true },
    totals: { type: mongoose.Schema.Types.Mixed, required: true },
    couponCode: { type: String, default: '' },
    status: {
      type: String,
      enum: ['pending', 'completed', 'expired'],
      default: 'pending',
      index: true
    },
    convertedOrderId: { type: String, default: '' },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      index: { expires: 0 }
    }
  },
  { timestamps: true }
);

const MongoosePendingCheckout =
  mongoose.models.PendingCheckout || mongoose.model('PendingCheckout', pendingCheckoutSchema);

const PendingCheckout = {
  find: (query = {}) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongoosePendingCheckout.find(query);
    return memoryDB.pendingCheckouts.find(query);
  },
  findOne: (query = {}) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongoosePendingCheckout.findOne(query);
    return memoryDB.pendingCheckouts.findOne(query);
  },
  create: (docData) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongoosePendingCheckout.create(docData);
    return memoryDB.pendingCheckouts.create({
      status: 'pending',
      razorpayOrderId: '',
      razorpayPaymentId: '',
      convertedOrderId: '',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...docData
    });
  },
  findOneAndUpdate: (query, update, options = {}) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongoosePendingCheckout.findOneAndUpdate(query, update, options);
    return memoryDB.pendingCheckouts.findOneAndUpdate(query, update, options);
  }
};

module.exports = PendingCheckout;
