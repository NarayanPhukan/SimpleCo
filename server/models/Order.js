const mongoose = require('mongoose');
const { getDBState } = require('../config/db');

const orderItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  itemNumber: { type: String, default: '' },
  sku: { type: String, default: '' },
  name: { type: String, required: true },
  color: { type: String, default: 'Default' },
  quantity: { type: Number, required: true, min: 1 },
  price: { type: Number, required: true },
  basePrice: { type: Number, default: 0 },
  gstRate: { type: Number, default: 5 },
  gstAmount: { type: Number, default: 0 },
  costPrice: { type: Number, default: 0 },
  image: { type: String, required: true },
  customNote: { type: String, default: '' }
});

const timelineStepSchema = new mongoose.Schema({
  stage: { type: String, required: true },
  title: { type: String, required: true },
  time: { type: String, required: true },
  completed: { type: Boolean, default: false },
  current: { type: Boolean, default: false },
  desc: { type: String, required: true }
});

const orderSchema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true, index: true },
  userEmail: { type: String, default: 'guest@babyygurll.in', index: true },
  dateFormatted: { type: String, required: true },
  statusStage: { type: Number, default: 0, min: 0, max: 4 },
  statusLabel: { type: String, default: 'Order Placed & Yarn Selected' },
  statusCode: { type: String, default: 'received' },
  shippingMethod: { type: String, default: 'standard' },
  carrier: { type: String, default: '' },
  trackingNumber: { type: String, default: '' },
  estimatedDelivery: { type: String, required: true },
  shippingAddress: {
    recipientName: { type: String, required: true },
    phone: { type: String, required: true },
    street: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    zip: { type: String, required: true },
    country: { type: String, default: 'India' }
  },
  paymentMethod: { type: String, default: 'Razorpay Online' },
  paymentStatus: { type: String, default: 'pending' },
  razorpayPaymentId: { type: String, default: '' },
  razorpayOrderId: { type: String, default: '' },
  subtotal: { type: Number, required: true },
  costTotal: { type: Number, default: 0 },
  profitTotal: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  couponCode: { type: String, default: '' },
  shippingCost: { type: Number, default: 0 },
  handlingFee: { type: Number, default: 0 },
  tax: { type: Number, default: 0 },
  gstIncluded: { type: Number, default: 0 },
  total: { type: Number, required: true },
  items: [orderItemSchema],
  timeline: [timelineStepSchema],
  returnReason: { type: String, default: '' },
  returnDate: { type: String, default: '' },
  returnStatus: { type: String, default: '' },
  cancelReason: { type: String, default: '' },
  cancelledAt: { type: String, default: '' },
  razorpayRefundId: { type: String, default: '' },
  refundStatus: { type: String, default: '' },
  refundAmount: { type: Number, default: 0 },
  shiprocketOrderId: { type: String, default: '' },
  shiprocketShipmentId: { type: String, default: '' },
  shiprocketPickupLocation: { type: String, default: '' },
  shiprocketStatus: { type: String, default: '' },
  shiprocketCourier: { type: String, default: '' },
  shiprocketAwb: { type: String, default: '' },
  shiprocketCurrentLocation: { type: String, default: '' },
  shiprocketCurrentActivity: { type: String, default: '' },
  shiprocketLastScanAt: { type: String, default: '' },
  shiprocketTrackUrl: { type: String, default: '' },
  shiprocketOrigin: { type: String, default: '' },
  shiprocketDestination: { type: String, default: '' },
  shiprocketPickupScheduledDate: { type: String, default: '' },
  shiprocketPickedAt: { type: String, default: '' },
  shiprocketDeliveredAt: { type: String, default: '' },
  shiprocketPickedUp: { type: Boolean, default: false },
  shiprocketScans: [
    {
      date: { type: String, default: '' },
      status: { type: String, default: '' },
      activity: { type: String, default: '' },
      location: { type: String, default: '' }
    }
  ]
}, { timestamps: true });

const MongooseOrder = mongoose.model('Order', orderSchema);

const Order = {
  find: (query) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.find(query);
    return memoryDB.orders.find(query);
  },
  findOne: (query) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.findOne(query);
    return memoryDB.orders.findOne(query);
  },
  findById: (id) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.findById(id);
    return memoryDB.orders.findById(id);
  },
  create: (doc) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.create(doc);
    return memoryDB.orders.create(doc);
  },
  insertMany: (docs) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.insertMany(docs);
    return memoryDB.orders.insertMany(docs);
  },
  countDocuments: (query) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.countDocuments(query);
    return memoryDB.orders.countDocuments(query);
  },
  findByIdAndUpdate: (id, update, options) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.findByIdAndUpdate(id, update, options);
    return memoryDB.orders.findByIdAndUpdate(id, update, options);
  },
  findByIdAndDelete: (id) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.findByIdAndDelete(id);
    return memoryDB.orders.findByIdAndDelete(id);
  },
  findOneAndUpdate: (query, update, options) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.findOneAndUpdate(query, update, options);
    return memoryDB.orders.findOneAndUpdate(query, update, options);
  },
  findOneAndDelete: (query) => {
    const { isConnected, memoryDB } = getDBState();
    if (isConnected) return MongooseOrder.findOneAndDelete(query);
    return memoryDB.orders.findOneAndDelete(query);
  }
};

module.exports = Order;
