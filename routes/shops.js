const express = require('express');
const Shop = require('../models/Shop');
const Deal = require('../models/Deal');
const User = require('../models/User');
const { auth, providerOnly } = require('../middleware/auth');
const { upload } = require('../config/cloudinary');

const router = express.Router();

// GET /api/shops - List all approved shops
router.get('/', async (req, res) => {
  try {
    const { category, area, search, page = 1, limit = 20 } = req.query;
    const cappedLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const pageNum = Math.max(Number(page) || 1, 1);
    const query = { isActive: true, providerStatus: 'approved' };

    if (category) query.category = category;
    if (area) query.area = area;
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { nameAr: { $regex: escaped, $options: 'i' } },
      ];
    }

    const shops = await Shop.find(query)
      .populate('owner', 'name avatar')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * cappedLimit)
      .limit(cappedLimit);

    const total = await Shop.countDocuments(query);

    res.json({
      shops,
      totalPages: Math.ceil(total / cappedLimit),
      currentPage: pageNum,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/shops/mine - Get current provider's shop
router.get('/mine', auth, async (req, res) => {
  try {
    const shop = await Shop.findOne({ owner: req.user._id }).populate('owner', 'name avatar phone');
    if (!shop) return res.status(404).json({ message: 'No shop found' });

    const deals = await Deal.find({ shop: shop._id, isActive: true })
      .sort({ createdAt: -1 });

    res.json({ shop, deals });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/shops/:id - Get shop details with deals
router.get('/:id', async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id).populate('owner', 'name avatar phone');
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    const deals = await Deal.find({ shop: shop._id, isActive: true })
      .sort({ createdAt: -1 });

    res.json({ shop, deals });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/shops - Create shop (becomes provider)
router.post('/', auth, async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { role: 'provider' });

    const existingShop = await Shop.findOne({ owner: req.user._id });
    if (existingShop) {
      return res.status(400).json({ message: 'You already have a shop' });
    }

    const { name, nameAr, description, descriptionAr, category, area, areaAr, address, addressAr, phone, whatsapp, openingTime, closingTime, pickupInstructions, pickupInstructionsAr } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Shop name is required' });
    }

    const shop = await Shop.create({
      name: name.trim(),
      nameAr: nameAr?.trim(),
      description: description?.trim(),
      descriptionAr: descriptionAr?.trim(),
      category,
      area: area || 'Amman',
      areaAr: areaAr?.trim(),
      address: address?.trim(),
      addressAr: addressAr?.trim(),
      phone: phone?.trim(),
      whatsapp: whatsapp?.trim(),
      openingTime,
      closingTime,
      pickupInstructions: pickupInstructions?.trim(),
      pickupInstructionsAr: pickupInstructionsAr?.trim(),
      owner: req.user._id,
    });

    res.status(201).json(shop);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// PUT /api/shops/:id - Update shop
router.put('/:id', auth, async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    if (shop.owner.toString() !== req.user._id.toString() && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const allowedFields = ['name', 'nameAr', 'description', 'descriptionAr', 'category', 'area', 'areaAr', 'address', 'addressAr', 'phone', 'whatsapp', 'openingTime', 'closingTime', 'pickupInstructions', 'pickupInstructionsAr', 'isActive'];
    const updateData = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) updateData[key] = req.body[key];
    }

    const updated = await Shop.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    });

    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE /api/shops/:id
router.delete('/:id', auth, async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    if (shop.owner.toString() !== req.user._id.toString() && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await Deal.deleteMany({ shop: shop._id });
    await Shop.findByIdAndDelete(req.params.id);

    res.json({ message: 'Shop and all its deals have been deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/shops/:id/follow
router.post('/:id/follow', auth, async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    const isFollowing = shop.followers.includes(req.user._id);

    if (isFollowing) {
      shop.followers.pull(req.user._id);
      await User.findByIdAndUpdate(req.user._id, { $pull: { followingShops: shop._id } });
    } else {
      shop.followers.push(req.user._id);
      await User.findByIdAndUpdate(req.user._id, { $push: { followingShops: shop._id } });
    }

    await shop.save();
    res.json({ isFollowing: !isFollowing, followerCount: shop.followers.length });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/shops/:id/upload
router.post('/:id/upload', auth, upload.single('image'), async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    if (shop.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No image uploaded' });
    }

    const field = req.body.field || 'logo';
    if (!['logo', 'coverImage'].includes(field)) {
      return res.status(400).json({ message: 'Invalid field' });
    }

    const url = (req.file.path && req.file.path.startsWith('http'))
      ? req.file.path
      : `/uploads/${req.file.filename}`;
    shop[field] = url;
    await shop.save();

    res.json({ url });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
