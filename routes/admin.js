const express = require('express');
const router = express.Router();
const { auth, adminOnly } = require('../middleware/auth');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Deal = require('../models/Deal');
const Order = require('../models/Order');
const Review = require('../models/Review');
const { cloudinary } = require('../config/cloudinary');

router.use(auth, adminOnly);

// ============ DASHBOARD STATS ============
router.get('/stats', async (req, res) => {
  try {
    const [users, shops, deals, orders, reviews, pendingShops] = await Promise.all([
      User.countDocuments(),
      Shop.countDocuments(),
      Deal.countDocuments(),
      Order.countDocuments(),
      Review.countDocuments(),
      Shop.countDocuments({ providerStatus: 'pending' }),
    ]);
    res.json({ users, shops, deals, orders, reviews, pendingShops });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ============ USERS ============
router.get('/users', async (req, res) => {
  try {
    const { page = 1, limit = 20, search, role } = req.query;
    const query = {};
    if (role) query.role = role;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }
    const users = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));
    const total = await User.countDocuments(query);
    res.json({ users, total, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/users/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    const shop = await Shop.findOne({ owner: user._id });
    const deals = await Deal.find({ provider: user._id });
    const orders = await Order.find({ customer: user._id }).limit(20);
    res.json({ user, shop, deals, orders });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/users/:id', async (req, res) => {
  try {
    const { name, email, role, phone, area } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { name, email, role, phone, area },
      { new: true, runValidators: true }
    ).select('-password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/users/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role === 'superadmin') {
      return res.status(403).json({ message: 'Cannot delete superadmin' });
    }
    const shop = await Shop.findOne({ owner: user._id });
    if (shop) {
      await Deal.deleteMany({ shop: shop._id });
      await Shop.deleteOne({ _id: shop._id });
    }
    await Order.deleteMany({ $or: [{ customer: user._id }, { provider: user._id }] });
    await Review.deleteMany({ user: user._id });
    await User.deleteOne({ _id: user._id });
    res.json({ message: 'User and all associated data deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ============ SHOPS ============
router.get('/shops', async (req, res) => {
  try {
    const { page = 1, limit = 20, search, category, status } = req.query;
    const query = {};
    if (category) query.category = category;
    if (status) query.providerStatus = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }
    const shops = await Shop.find(query)
      .populate('owner', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));
    const total = await Shop.countDocuments(query);
    res.json({ shops, total, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/shops/:id', async (req, res) => {
  try {
    const shop = await Shop.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    res.json(shop);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/shops/:id', async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    await Deal.deleteMany({ shop: shop._id });
    await Shop.deleteOne({ _id: shop._id });
    res.json({ message: 'Shop and all deals deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/shops/:id/verify', async (req, res) => {
  try {
    const shop = await Shop.findByIdAndUpdate(
      req.params.id,
      { isVerified: req.body.isVerified, verifiedAt: new Date(), verifiedBy: req.user._id },
      { new: true }
    );
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    res.json(shop);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/shops/:id/status', async (req, res) => {
  try {
    const { providerStatus } = req.body;
    if (!['pending', 'approved', 'rejected', 'suspended'].includes(providerStatus)) {
      return res.status(400).json({ message: 'Invalid status' });
    }
    const shop = await Shop.findByIdAndUpdate(
      req.params.id,
      { providerStatus, verifiedAt: providerStatus === 'approved' ? new Date() : undefined, verifiedBy: providerStatus === 'approved' ? req.user._id : undefined },
      { new: true }
    );
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    res.json(shop);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/shops/:id/toggle-active', async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    shop.isActive = !shop.isActive;
    await shop.save();
    res.json(shop);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ============ DEALS ============
router.get('/deals', async (req, res) => {
  try {
    const { page = 1, limit = 20, search, category } = req.query;
    const query = {};
    if (category) query.category = category;
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }
    const deals = await Deal.find(query)
      .populate('shop', 'name')
      .populate('provider', 'name email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));
    const total = await Deal.countDocuments(query);
    res.json({ deals, total, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/deals/:id', async (req, res) => {
  try {
    const deal = await Deal.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    res.json(deal);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/deals/:id', async (req, res) => {
  try {
    const deal = await Deal.findById(req.params.id);
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    if (cloudinary) {
      for (const imageUrl of deal.images) {
        try {
          const publicId = imageUrl.split('/').slice(-2).join('/').split('.')[0];
          await cloudinary.uploader.destroy(publicId);
        } catch (e) {}
      }
    }
    await Deal.deleteOne({ _id: deal._id });
    res.json({ message: 'Deal deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.put('/deals/:id/toggle-active', async (req, res) => {
  try {
    const deal = await Deal.findById(req.params.id);
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    deal.isActive = !deal.isActive;
    await deal.save();
    res.json(deal);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ============ ORDERS ============
router.get('/orders', async (req, res) => {
  try {
    const { page = 1, limit = 20, status } = req.query;
    const query = {};
    if (status) query.status = status;
    const orders = await Order.find(query)
      .populate('customer', 'name email phone')
      .populate('provider', 'name email')
      .populate('shop', 'name')
      .populate('deal', 'title dealPrice')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));
    const total = await Order.countDocuments(query);
    res.json({ orders, total, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ============ REVIEWS ============
router.get('/reviews', async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const reviews = await Review.find()
      .populate('user', 'name email')
      .populate('shop', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));
    const total = await Review.countDocuments();
    res.json({ reviews, total, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.delete('/reviews/:id', async (req, res) => {
  try {
    const review = await Review.findByIdAndDelete(req.params.id);
    if (!review) return res.status(404).json({ message: 'Review not found' });
    res.json({ message: 'Review deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
