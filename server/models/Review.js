const mongoose = require('mongoose');
const { getDBState } = require('../config/db');

const reviewSchema = new mongoose.Schema({
  productId: { type: String, default: '', index: true },
  productName: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true },
  city: { type: String, default: 'Assam', trim: true },
  email: { type: String, default: '', trim: true, lowercase: true },
  rating: { type: Number, required: true, min: 1, max: 5, default: 5 },
  quote: { type: String, required: true, trim: true },
  photo: { type: String, default: '' },
  initials: { type: String, default: 'BG', trim: true },
  verified: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

const MongooseReview = mongoose.models.Review || mongoose.model('Review', reviewSchema);

const useMongoose = () => mongoose.connection.readyState === 1 || getDBState().isConnected;

const Review = {
  find: (query = {}) => {
    if (useMongoose()) return MongooseReview.find(query);
    return getDBState().memoryDB.reviews.find(query);
  },
  findOne: (query = {}) => {
    if (useMongoose()) return MongooseReview.findOne(query);
    return getDBState().memoryDB.reviews.findOne(query);
  },
  findById: (id) => {
    if (useMongoose()) return MongooseReview.findById(id);
    return getDBState().memoryDB.reviews.findById(id);
  },
  create: (docData) => {
    if (useMongoose()) return MongooseReview.create(docData);
    return getDBState().memoryDB.reviews.create(docData);
  },
  countDocuments: (query = {}) => {
    if (useMongoose()) return MongooseReview.countDocuments(query);
    return getDBState().memoryDB.reviews.countDocuments(query);
  },
  findByIdAndDelete: (id) => {
    if (useMongoose()) return MongooseReview.findByIdAndDelete(id);
    return getDBState().memoryDB.reviews.findByIdAndDelete(id);
  },
  findOneAndDelete: (query = {}) => {
    if (useMongoose()) return MongooseReview.findOneAndDelete(query);
    return getDBState().memoryDB.reviews.findOneAndDelete(query);
  }
};

module.exports = Review;
