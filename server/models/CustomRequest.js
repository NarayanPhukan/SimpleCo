const mongoose = require('mongoose');
const { getDBState } = require('../config/db');

const customRequestSchema = new mongoose.Schema({
  requestId: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  whatsapp: { type: String, required: true, trim: true },
  location: { type: String, required: true, trim: true },
  email: { type: String, default: '', trim: true, lowercase: true },
  category: { type: String, default: 'Custom Crochet Commission', trim: true },
  budget: { type: String, default: '₹1,000 – ₹2,500', trim: true },
  description: { type: String, default: '', trim: true },
  demoId: { type: String, default: '' },
  demoTitle: { type: String, default: '' },
  demoImage: { type: String, default: '' },
  referenceImage: { type: String, default: '' },
  status: {
    type: String,
    enum: ['new', 'contacted', 'quoted', 'in_progress', 'completed', 'archived'],
    default: 'new',
    index: true
  },
  adminNote: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

const MongooseCustomRequest = mongoose.models.CustomRequest || mongoose.model('CustomRequest', customRequestSchema);
const useMongoose = () => mongoose.connection.readyState === 1 || getDBState().isConnected;

const CustomRequest = {
  find: (query = {}) => {
    if (useMongoose()) return MongooseCustomRequest.find(query);
    return getDBState().memoryDB.customRequests.find(query);
  },
  findOne: (query = {}) => {
    if (useMongoose()) return MongooseCustomRequest.findOne(query);
    return getDBState().memoryDB.customRequests.findOne(query);
  },
  findById: (id) => {
    if (useMongoose()) return MongooseCustomRequest.findById(id);
    return getDBState().memoryDB.customRequests.findById(id);
  },
  create: (docData) => {
    if (useMongoose()) return MongooseCustomRequest.create(docData);
    return getDBState().memoryDB.customRequests.create(docData);
  },
  findByIdAndUpdate: (id, update, options) => {
    if (useMongoose()) return MongooseCustomRequest.findByIdAndUpdate(id, update, options);
    return getDBState().memoryDB.customRequests.findByIdAndUpdate(id, update, options);
  },
  findByIdAndDelete: (id) => {
    if (useMongoose()) return MongooseCustomRequest.findByIdAndDelete(id);
    return getDBState().memoryDB.customRequests.findByIdAndDelete(id);
  }
};

module.exports = CustomRequest;
