const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  deal: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Deal',
  },
  shop: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Shop',
    required: true,
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5,
  },
  text: {
    type: String,
    maxlength: 1000,
    default: '',
  },
}, { timestamps: true });

reviewSchema.index({ user: 1, shop: 1 }, { unique: true });

module.exports = mongoose.model('Review', reviewSchema);
