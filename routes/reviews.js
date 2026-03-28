const express = require('express');
const Review = require('../models/Review');
const Shop = require('../models/Shop');
const { auth } = require('../middleware/auth');

const router = express.Router();

// GET /api/reviews/shop/:shopId
router.get('/shop/:shopId', async (req, res) => {
  try {
    const reviews = await Review.find({ shop: req.params.shopId })
      .populate('user', 'name avatar')
      .sort({ createdAt: -1 });

    const count = reviews.length;
    const avgRating = count > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / count : 0;

    res.json({ reviews, avgRating: Math.round(avgRating * 10) / 10, count });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/reviews/shop/:shopId
router.post('/shop/:shopId', auth, async (req, res) => {
  try {
    const { rating, text } = req.body;
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    const shop = await Shop.findById(req.params.shopId);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    if (shop.owner.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'Cannot review your own shop' });
    }

    const review = await Review.findOneAndUpdate(
      { user: req.user._id, shop: req.params.shopId },
      { rating, text, user: req.user._id, shop: req.params.shopId },
      { upsert: true, new: true, runValidators: true }
    );

    // Update shop rating
    const allReviews = await Review.find({ shop: req.params.shopId });
    const avg = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
    await Shop.findByIdAndUpdate(req.params.shopId, {
      rating: Math.round(avg * 10) / 10,
      totalReviews: allReviews.length,
    });

    res.json(review);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE /api/reviews/:id
router.delete('/:id', auth, async (req, res) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) return res.status(404).json({ message: 'Review not found' });
    if (review.user.toString() !== req.user._id.toString() && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const shopId = review.shop;
    await Review.findByIdAndDelete(req.params.id);

    // Recalculate shop rating
    const allReviews = await Review.find({ shop: shopId });
    const avg = allReviews.length > 0 ? allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length : 0;
    await Shop.findByIdAndUpdate(shopId, {
      rating: Math.round(avg * 10) / 10,
      totalReviews: allReviews.length,
    });

    res.json({ message: 'Review deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
