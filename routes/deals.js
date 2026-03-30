const express = require('express');
const Deal = require('../models/Deal');
const Shop = require('../models/Shop');
const { auth, providerOnly } = require('../middleware/auth');
const { upload } = require('../config/cloudinary');

const router = express.Router();

// GET /api/deals - List deals with filters
router.get('/', async (req, res) => {
  try {
    const { category, search, sort, minPrice, maxPrice, shopId, page = 1, limit = 20 } = req.query;
    const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const pageNum = Math.max(Number(page) || 1, 1);
    const query = { isActive: true, quantityRemaining: { $gt: 0 } };

    if (category) query.category = category;
    if (shopId) query.shop = shopId;
    if (minPrice || maxPrice) {
      query.dealPrice = {};
      if (minPrice) query.dealPrice.$gte = Number(minPrice);
      if (maxPrice) query.dealPrice.$lte = Number(maxPrice);
    }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { titleAr: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
      ];
    }

    let sortOption = { createdAt: -1 };
    switch (sort) {
      case 'price-low': sortOption = { dealPrice: 1 }; break;
      case 'price-high': sortOption = { dealPrice: -1 }; break;
      case 'discount': sortOption = { discountPercentage: -1 }; break;
      case 'ending-soon': sortOption = { quantityRemaining: 1 }; break;
    }

    const deals = await Deal.find(query)
      .populate('shop', 'name nameAr logo area rating category')
      .populate('provider', 'name avatar')
      .sort(sortOption)
      .skip((pageNum - 1) * cappedLimit)
      .limit(cappedLimit);

    const total = await Deal.countDocuments(query);

    res.json({
      deals,
      totalPages: Math.ceil(total / cappedLimit),
      currentPage: pageNum,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/deals/featured - Get featured/urgent deals
router.get('/featured', async (req, res) => {
  try {
    const deals = await Deal.find({ isActive: true, quantityRemaining: { $gt: 0 } })
      .populate('shop', 'name nameAr logo area rating')
      .sort({ quantityRemaining: 1 })
      .limit(10);

    res.json(deals);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/deals/:id - Get single deal
router.get('/:id', async (req, res) => {
  try {
    const deal = await Deal.findById(req.params.id)
      .populate('shop', 'name nameAr logo coverImage area address rating totalReviews phone whatsapp openingTime closingTime pickupInstructions pickupInstructionsAr category')
      .populate('provider', 'name avatar');
    if (!deal) return res.status(404).json({ message: 'Deal not found' });

    res.json(deal);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/deals - Create deal (provider only)
router.post('/', auth, providerOnly, async (req, res) => {
  try {
    const shop = await Shop.findOne({ owner: req.user._id });
    if (!shop) {
      return res.status(400).json({ message: 'You need to create a shop first' });
    }
    if (shop.providerStatus !== 'approved') {
      return res.status(403).json({ message: 'Your shop must be approved before adding deals' });
    }

    const { title, titleAr, description, descriptionAr, category, originalPrice, dealPrice, quantityTotal, pickupStart, pickupEnd, availableDate, isSurpriseBox, tags, image } = req.body;

    if (!title || !originalPrice || !dealPrice || !quantityTotal) {
      return res.status(400).json({ message: 'Title, original price, deal price, and quantity are required' });
    }

    if (dealPrice >= originalPrice) {
      return res.status(400).json({ message: 'Deal price must be less than original price' });
    }

    const deal = await Deal.create({
      shop: shop._id,
      provider: req.user._id,
      title: title.trim(),
      titleAr: titleAr?.trim(),
      description: description?.trim(),
      descriptionAr: descriptionAr?.trim(),
      category,
      originalPrice,
      dealPrice,
      quantityTotal,
      quantityRemaining: quantityTotal,
      pickupStart,
      pickupEnd,
      availableDate: availableDate || new Date(),
      isSurpriseBox: isSurpriseBox || false,
      tags: tags || [],
      ...(image ? { image } : {}),
    });

    const populated = await deal.populate('shop', 'name nameAr logo area');
    res.status(201).json(populated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// PUT /api/deals/:id - Update deal
router.put('/:id', auth, providerOnly, async (req, res) => {
  try {
    const deal = await Deal.findById(req.params.id);
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    if (deal.provider.toString() !== req.user._id.toString() && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const allowedFields = ['title', 'titleAr', 'description', 'descriptionAr', 'category', 'originalPrice', 'dealPrice', 'quantityTotal', 'quantityRemaining', 'pickupStart', 'pickupEnd', 'availableDate', 'isSurpriseBox', 'isActive', 'tags'];
    const updateData = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) updateData[key] = req.body[key];
    }

    if (updateData.originalPrice && updateData.dealPrice) {
      updateData.discountPercentage = Math.round(((updateData.originalPrice - updateData.dealPrice) / updateData.originalPrice) * 100);
    }

    const updated = await Deal.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    }).populate('shop', 'name nameAr logo area');

    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE /api/deals/:id
router.delete('/:id', auth, providerOnly, async (req, res) => {
  try {
    const deal = await Deal.findById(req.params.id);
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    if (deal.provider.toString() !== req.user._id.toString() && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await Deal.findByIdAndDelete(req.params.id);
    res.json({ message: 'Deal deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/deals/:id/like - Like/unlike deal
router.post('/:id/like', auth, async (req, res) => {
  try {
    const deal = await Deal.findById(req.params.id);
    if (!deal) return res.status(404).json({ message: 'Deal not found' });

    const isLiked = deal.likes.includes(req.user._id);

    if (isLiked) {
      deal.likes.pull(req.user._id);
      await User.findByIdAndUpdate(req.user._id, { $pull: { savedDeals: deal._id } });
    } else {
      deal.likes.push(req.user._id);
      await User.findByIdAndUpdate(req.user._id, { $push: { savedDeals: deal._id } });
    }

    await deal.save();
    res.json({ isLiked: !isLiked, likeCount: deal.likes.length });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/deals/:id/upload - Upload deal image
router.post('/:id/upload', auth, upload.array('images', 5), async (req, res) => {
  try {
    const deal = await Deal.findById(req.params.id);
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    if (deal.provider.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'No images uploaded' });
    }

    const urls = req.files.map(f =>
      (f.path && f.path.startsWith('http')) ? f.path : `/uploads/${f.filename}`
    );

    deal.images.push(...urls);
    if (!deal.image && urls.length > 0) deal.image = urls[0];
    await deal.save();

    res.json({ urls });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
