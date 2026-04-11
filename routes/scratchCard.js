const express = require('express');
const User = require('../models/User');
const ScratchCard = require('../models/ScratchCard');
const { isAuthenticated } = require('../middleware');

const router = express.Router();

router.get('/scratch-card/pending', isAuthenticated, async (req, res) => {
  const pending = req.session.pendingScratchCard;
  if (!pending) return res.json({ card: null });

  delete req.session.pendingScratchCard;
  await req.session.save();

  const card = await ScratchCard.findOne({ _id: pending.id, user: req.session.userId });
  if (!card) return res.json({ card: null });

  return res.json({
    card: {
      id: card._id,
      rewardType: card.rewardType,
      rewardAmount: card.rewardAmount || 0,
      status: card.status,
    },
  });
});

router.post('/scratch-card/:id/claim', isAuthenticated, async (req, res) => {
  try {
    const card = await ScratchCard.findOne({ _id: req.params.id, user: req.session.userId });
    if (!card) return res.status(404).json({ ok: false, message: 'Scratch card not found.' });
    if (card.status === 'claimed') return res.status(400).json({ ok: false, message: 'Already claimed.' });
    if (card.rewardType !== 'cashback') return res.status(400).json({ ok: false, message: 'No cashback on this card.' });

    card.status = 'claimed';
    await card.save();

    const user = await User.findById(req.session.userId);
    if (!user) return res.status(404).json({ ok: false, message: 'User not found.' });

    user.walletBalance += card.rewardAmount;
    await user.save();

    return res.json({ ok: true, rewardAmount: card.rewardAmount, newBalance: user.walletBalance });
  } catch (err) {
    console.error('Claim error:', err.message);
    return res.status(500).json({ ok: false, message: 'Something went wrong.' });
  }
});

// ✅ List route — dono /scratch-cards aur /scratch-card handle karta hai
router.get('/scratch-cards', isAuthenticated, async (req, res) => {
  try {
    const cards = await ScratchCard.find({ user: req.session.userId })
      .sort({ createdAt: -1 })
      .limit(50);

    return res.render('scratch-card/list', {
      pageTitle: 'My Scratch Cards',
      activeTab: 'profile',
      cards,
    });
  } catch (err) {
    console.error('Scratch cards list error:', err.message);
    return res.status(500).render('error', {
      pageTitle: 'Error',
      statusCode: 500,
      message: 'Could not load scratch cards.',
      isAuthenticated: true,
    });
  }
});

module.exports = router;
