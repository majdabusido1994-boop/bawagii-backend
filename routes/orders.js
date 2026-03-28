const express = require('express');
const Order = require('../models/Order');
const Deal = require('../models/Deal');
const User = require('../models/User');
const { auth } = require('../middleware/auth');

const router = express.Router();

// GET /api/orders - Get user's orders
router.get('/', auth, async (req, res) => {
  try {
    const { role } = req.query;
    const query = role === 'provider'
      ? { provider: req.user._id }
      : { customer: req.user._id };

    const orders = await Order.find(query)
      .populate('customer', 'name avatar phone')
      .populate('provider', 'name avatar phone')
      .populate('shop', 'name logo')
      .populate('deal', 'title titleAr image dealPrice originalPrice category pickupStart pickupEnd')
      .sort({ createdAt: -1 });

    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/orders/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('customer', 'name avatar phone')
      .populate('provider', 'name avatar phone')
      .populate('shop', 'name logo address pickupInstructions')
      .populate('deal', 'title titleAr image dealPrice originalPrice category pickupStart pickupEnd');

    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (order.customer._id.toString() !== req.user._id.toString() &&
        order.provider._id.toString() !== req.user._id.toString() &&
        req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    res.json(order);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/orders - Create order
router.post('/', auth, async (req, res) => {
  try {
    const { dealId, quantity, paymentMethod, notes, customerPhone } = req.body;

    if (!dealId) {
      return res.status(400).json({ message: 'Deal ID is required' });
    }

    const deal = await Deal.findById(dealId).populate('shop');
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    if (!deal.isActive) return res.status(400).json({ message: 'This deal is no longer active' });

    const qty = Math.max(1, Number(quantity) || 1);
    if (deal.quantityRemaining < qty) {
      return res.status(400).json({ message: 'Not enough quantity remaining' });
    }

    if (deal.provider.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot order your own deal' });
    }

    const totalPrice = deal.dealPrice * qty;
    const savedAmount = (deal.originalPrice - deal.dealPrice) * qty;

    const order = await Order.create({
      customer: req.user._id,
      provider: deal.provider,
      shop: deal.shop._id,
      deal: deal._id,
      quantity: qty,
      totalPrice,
      paymentMethod: paymentMethod || 'cash',
      notes,
      customerPhone: customerPhone || req.user.phone,
      statusHistory: [{ status: 'pending', note: 'Order placed' }],
    });

    // Decrease remaining quantity
    deal.quantityRemaining -= qty;
    if (deal.quantityRemaining <= 0) deal.isActive = false;
    await deal.save();

    // Update user stats
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { totalOrders: 1, totalSaved: savedAmount },
    });

    // Update shop stats
    const Shop = require('../models/Shop');
    await Shop.findByIdAndUpdate(deal.shop._id, {
      $inc: { totalSaved: savedAmount },
    });

    // Emit socket event to provider
    const io = req.app.get('io');
    if (io) {
      io.to(deal.provider.toString()).emit('newOrder', {
        orderId: order._id,
        customerName: req.user.name,
      });
    }

    const populated = await order.populate([
      { path: 'customer', select: 'name avatar phone' },
      { path: 'shop', select: 'name logo' },
      { path: 'deal', select: 'title image dealPrice pickupStart pickupEnd' },
    ]);

    res.status(201).json(populated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// PUT /api/orders/:id/status
router.put('/:id/status', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const isProvider = order.provider.toString() === req.user._id.toString();
    const isCustomer = order.customer.toString() === req.user._id.toString();

    if (!isProvider && !isCustomer && req.user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const { status, note } = req.body;

    // Customers can only cancel pending orders
    if (isCustomer && (status !== 'cancelled' || order.status !== 'pending')) {
      return res.status(403).json({ message: 'You can only cancel pending orders' });
    }

    const validStatuses = ['confirmed', 'ready', 'picked_up', 'cancelled', 'no_show'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    if (['picked_up', 'cancelled', 'no_show'].includes(order.status)) {
      return res.status(400).json({ message: 'Cannot update a completed or cancelled order' });
    }

    order.status = status;
    order.statusHistory.push({ status, note: note || '' });

    if (status === 'confirmed') order.confirmedAt = new Date();
    if (status === 'picked_up') order.pickedUpAt = new Date();
    if (status === 'cancelled') {
      order.cancelledAt = new Date();
      // Restore deal quantity
      await Deal.findByIdAndUpdate(order.deal, {
        $inc: { quantityRemaining: order.quantity },
        isActive: true,
      });
    }

    await order.save();

    const io = req.app.get('io');
    if (io) {
      io.to(order.customer.toString()).emit('orderUpdate', {
        orderId: order._id,
        status,
      });
    }

    res.json(order);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
