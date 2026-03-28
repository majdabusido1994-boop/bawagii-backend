const mongoose = require('mongoose');

const shopSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  name: {
    type: String,
    required: [true, 'Shop name is required'],
    trim: true,
  },
  nameAr: {
    type: String,
    default: '',
    trim: true,
  },
  slug: {
    type: String,
    unique: true,
    sparse: true,
  },
  description: {
    type: String,
    maxlength: 1000,
    default: '',
  },
  descriptionAr: {
    type: String,
    maxlength: 1000,
    default: '',
  },
  category: {
    type: String,
    enum: ['bakery', 'restaurant', 'grocery', 'cafe', 'sweets', 'other'],
    default: 'other',
  },
  phone: {
    type: String,
    default: '',
  },
  whatsapp: {
    type: String,
    default: '',
  },
  logo: {
    type: String,
    default: '',
  },
  coverImage: {
    type: String,
    default: '',
  },
  address: {
    type: String,
    default: '',
  },
  addressAr: {
    type: String,
    default: '',
  },
  area: {
    type: String,
    default: 'Amman',
  },
  areaAr: {
    type: String,
    default: '',
  },
  latitude: Number,
  longitude: Number,
  rating: {
    type: Number,
    default: 0,
    min: 0,
    max: 5,
  },
  totalReviews: {
    type: Number,
    default: 0,
  },
  totalSaved: {
    type: Number,
    default: 0,
  },
  followers: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  }],
  pickupInstructions: {
    type: String,
    default: '',
  },
  pickupInstructionsAr: {
    type: String,
    default: '',
  },
  openingTime: {
    type: String,
    default: '07:00',
  },
  closingTime: {
    type: String,
    default: '22:00',
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  providerStatus: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'suspended'],
    default: 'pending',
  },
  verifiedAt: Date,
  verifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
}, { timestamps: true });

shopSchema.virtual('followerCount').get(function () {
  return this.followers ? this.followers.length : 0;
});

shopSchema.set('toJSON', { virtuals: true });

shopSchema.pre('save', function (next) {
  if (!this.slug && this.name) {
    this.slug = this.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  next();
});

module.exports = mongoose.model('Shop', shopSchema);
