const mongoose = require('mongoose');

const dealSchema = new mongoose.Schema({
  shop: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Shop',
    required: true,
  },
  provider: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  title: {
    type: String,
    required: [true, 'Deal title is required'],
    trim: true,
  },
  titleAr: {
    type: String,
    default: '',
    trim: true,
  },
  description: {
    type: String,
    maxlength: 2000,
    default: '',
  },
  descriptionAr: {
    type: String,
    maxlength: 2000,
    default: '',
  },
  image: {
    type: String,
    default: '',
  },
  images: [{
    type: String,
  }],
  category: {
    type: String,
    enum: ['bread', 'pastry', 'meals', 'groceries', 'sweets', 'mixed', 'drinks', 'other'],
    default: 'other',
  },
  originalPrice: {
    type: Number,
    required: [true, 'Original price is required'],
    min: 0,
  },
  dealPrice: {
    type: Number,
    required: [true, 'Deal price is required'],
    min: 0,
  },
  discountPercentage: {
    type: Number,
    default: 0,
  },
  quantityTotal: {
    type: Number,
    required: true,
    min: 1,
  },
  quantityRemaining: {
    type: Number,
    required: true,
    min: 0,
  },
  pickupStart: {
    type: String,
    default: '17:00',
  },
  pickupEnd: {
    type: String,
    default: '20:00',
  },
  availableDate: {
    type: Date,
    default: Date.now,
  },
  isSurpriseBox: {
    type: Boolean,
    default: false,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  likes: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  }],
  tags: [String],
}, { timestamps: true });

dealSchema.pre('save', function (next) {
  if (this.originalPrice > 0) {
    this.discountPercentage = Math.round(((this.originalPrice - this.dealPrice) / this.originalPrice) * 100);
  }
  next();
});

dealSchema.index({ title: 'text', description: 'text', tags: 'text' });

module.exports = mongoose.model('Deal', dealSchema);
