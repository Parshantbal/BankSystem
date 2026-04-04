const express = require('express');

const FaceEnrollment = require('../models/FaceEnrollment');
const { isAuthenticated } = require('../middleware');
const { ensureDemoCard, generateVirtualCardState } = require('../util/cardService');
const { hashValue, readCookieValue } = require('../util/helpers');
const { removeFaceImage } = require('../util/faceService');

const router = express.Router();

router.post('/card/toggle-freeze', isAuthenticated, async (req, res) => {
  const card = await ensureDemoCard(req.session.userId);
  card.isFrozen = !card.isFrozen;
  await card.save();

  req.flash(
    'success',
    card.isFrozen ? 'Your SafeBank card is now frozen.' : 'Your SafeBank card is active again.'
  );
  return res.redirect('/security');
});

router.post('/card/generate-virtual', isAuthenticated, async (req, res) => {
  const card = await ensureDemoCard(req.session.userId);
  if (card.isFrozen) {
    req.flash('error', 'Unfreeze your card before generating a virtual card.');
    return res.redirect('/security');
  }

  Object.assign(card, generateVirtualCardState());
  await card.save();

  req.flash('success', 'A fresh virtual card is ready for secure online payments.');
  return res.redirect('/security');
});

router.post('/face/remove-device', isAuthenticated, async (req, res) => {
  const enrollmentId = req.body.enrollmentId;
  const enrollment = await FaceEnrollment.findOne({
    _id: enrollmentId,
    user: req.session.userId,
    status: 'active',
  });

  if (!enrollment) {
    req.flash('error', 'Trusted device not found.');
    return res.redirect('/security');
  }

  enrollment.status = 'removed';
  await enrollment.save();
  await removeFaceImage(enrollment.imagePath);

  const currentDeviceToken = readCookieValue(req.headers.cookie, 'safebank_device');
  if (currentDeviceToken && hashValue(currentDeviceToken) === enrollment.deviceTokenHash) {
    res.clearCookie('safebank_device');
  }

  req.flash('success', 'Trusted face-login device removed.');
  return res.redirect('/security');
});

module.exports = router;

