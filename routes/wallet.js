const express = require('express');
const mongoose = require('mongoose');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { isAuthenticated, validateAddMoney, validateTransfer } = require('../middleware');
const { ensureDemoCard } = require('../util/cardService');
const { generateReference, safeRedirect } = require('../util/helpers');
const { evaluateTransferRisk } = require('../util/riskEngine');
const { generateScratchCard } = require('../util/scratchCardService');
const { sendOtp, verifyOtp } = require('../util/otpService');

const LARGE_TRANSFER_THRESHOLD = 25000;

const router = express.Router();

// ─── Add money ────────────────────────────────────────────────────────────────
router.post('/add-money', isAuthenticated, validateAddMoney, async (req, res) => {
  const redirectTo = safeRedirect(req.body.redirectTo, '/payments');
  const user = await User.findById(req.session.userId);

  if (!user) {
    req.flash('error', 'Please log in again to continue.');
    return res.redirect('/login');
  }

  user.walletBalance += req.body.amount;
  await user.save();

  await Transaction.create({
    type: 'topup_demo',
    amount: req.body.amount,
    status: 'success',
    reference: generateReference('TOP'),
    source: 'manual_topup',
    receiverUser: user._id,
  });

  req.flash('success', `Added ${res.locals.formatCurrency(req.body.amount)} to your SafeBank wallet.`);
  return res.redirect(redirectTo);
});

// ─── Helper: transfer without mongo transaction ───────────────────────────────
async function transferWithoutMongoTransaction({ senderId, receiverPhone, amount, reference, riskFlag, riskReason }) {
  const sender   = await User.findOne({ _id: senderId, status: 'active' });
  if (!sender)   throw new Error('Your session expired. Please log in again.');

  const receiver = await User.findOne({ phone: receiverPhone, phoneVerified: true, status: 'active' });
  if (!receiver) throw new Error('Receiver account was not found.');

  if (String(sender._id) === String(receiver._id)) throw new Error('You cannot send money to yourself.');
  if (sender.walletBalance < amount) throw new Error('Insufficient balance for this transfer.');

  sender.walletBalance   -= amount;
  receiver.walletBalance += amount;
  await sender.save();
  await receiver.save();

  const transactions = await Transaction.create([
    { type: 'transfer_out', amount, status: 'success', reference, source: 'wallet_transfer', senderUser: sender._id, receiverUser: receiver._id, riskFlag, riskReason },
    { type: 'transfer_in',  amount, status: 'success', reference, source: 'wallet_transfer', senderUser: sender._id, receiverUser: receiver._id, riskFlag, riskReason },
  ]);

  return transactions[0];
}

// ─── Helper: do actual transfer ───────────────────────────────────────────────
async function doTransfer({ senderId, receiverPhone, amount, reference, riskFlag, riskReason }) {
  let transferOutTransaction = null;
  let session;

  try {
    session = await mongoose.startSession();
    session.startTransaction();

    const sender   = await User.findOne({ _id: senderId, status: 'active' }).session(session);
    const receiver = await User.findOne({ phone: receiverPhone, phoneVerified: true, status: 'active' }).session(session);

    if (!sender)   throw new Error('Your session expired. Please log in again.');
    if (!receiver) throw new Error('Receiver account was not found.');
    if (String(sender._id) === String(receiver._id)) throw new Error('You cannot send money to yourself.');
    if (sender.walletBalance < amount) throw new Error('Insufficient balance for this transfer.');

    sender.walletBalance   -= amount;
    receiver.walletBalance += amount;

    await sender.save({ session });
    await receiver.save({ session });

    const created = await Transaction.create([
      { type: 'transfer_out', amount, status: 'success', reference, source: 'wallet_transfer', senderUser: sender._id, receiverUser: receiver._id, riskFlag, riskReason },
      { type: 'transfer_in',  amount, status: 'success', reference, source: 'wallet_transfer', senderUser: sender._id, receiverUser: receiver._id, riskFlag, riskReason },
    ], { session });

    transferOutTransaction = created[0];
    await session.commitTransaction();

  } catch (error) {
    if (session) await session.abortTransaction().catch(() => {});

    if (/replica set/.test(error.message)) {
      transferOutTransaction = await transferWithoutMongoTransaction({ senderId, receiverPhone, amount, reference, riskFlag, riskReason });
    } else {
      throw error;
    }
  } finally {
    if (session) session.endSession();
  }

  return transferOutTransaction;
}

// ─── Send OTP for large transfer ──────────────────────────────────────────────
router.post('/transfer/send-verify-otp', isAuthenticated, async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);

    if (!user || !user.email)
      return res.status(400).json({ ok: false, message: 'No email linked to this account.' });

    if (!req.session.pendingTransfer)
      return res.status(400).json({ ok: false, message: 'No pending transfer found.' });

    await sendOtp({ email: user.email, purpose: 'transfer_verify' });

    const maskedEmail = user.email.replace(/(.{2})(.*)(@.*)/, '$1***$3');
    return res.json({ ok: true, maskedEmail });

  } catch (err) {
    console.error('Transfer OTP error:', err.message);
    return res.status(500).json({ ok: false, message: err.message || 'Could not send OTP.' });
  }
});

// ─── Verify OTP and complete large transfer ───────────────────────────────────
router.post('/transfer/verify-and-complete', isAuthenticated, async (req, res) => {
  try {
    const code = String(req.body.code || '').trim();
    const user = await User.findById(req.session.userId);

    if (!user || !user.email)
      return res.status(400).json({ ok: false, message: 'User not found.' });

    const pending = req.session.pendingTransfer;
    if (!pending)
      return res.status(400).json({ ok: false, message: 'Transfer session expired. Please try again.' });

    // 90 second check
    const elapsed = (Date.now() - pending.initiatedAt) / 1000;
    if (elapsed > 90) {
      delete req.session.pendingTransfer;
      await req.session.save();
      return res.status(400).json({ ok: false, message: 'Verification time expired. Please initiate the transfer again.' });
    }

    // OTP verify
    const otpResult = verifyOtp({ email: user.email, purpose: 'transfer_verify', code });
    if (!otpResult.ok)
      return res.status(400).json({ ok: false, message: otpResult.message });

    // Transfer complete
    const { receiverPhone, amount, reference, riskFlag, riskReason } = pending;
    delete req.session.pendingTransfer;
    await req.session.save();

    let transferOutTransaction;
    try {
      transferOutTransaction = await doTransfer({ senderId: req.session.userId, receiverPhone, amount, reference, riskFlag, riskReason });
    } catch (transferErr) {
      return res.status(500).json({ ok: false, message: transferErr.message });
    }

    // Scratch card
    try {
      if (transferOutTransaction?._id) {
        const scratchCard = await generateScratchCard({
          userId:        req.session.userId,
          transactionId: transferOutTransaction._id,
          amount,
        });
        if (scratchCard?._id) {
          req.session.pendingScratchCard = {
            id:           String(scratchCard._id),
            rewardType:   scratchCard.rewardType,
            rewardAmount: scratchCard.rewardAmount || 0,
          };
          await req.session.save();
        }
      }
    } catch (scratchErr) {
      console.error('Scratch card error:', scratchErr.message);
    }

    req.flash('success', `Transfer of ₹${amount} completed. Reference: ${reference}`);
    return res.json({ ok: true });

  } catch (err) {
    console.error('Verify transfer error:', err.message);
    return res.status(500).json({ ok: false, message: 'Something went wrong.' });
  }
});

// ─── Main transfer route ──────────────────────────────────────────────────────
router.post('/transfer', isAuthenticated, validateTransfer, async (req, res) => {
  const redirectTo = safeRedirect(req.body.redirectTo, '/payments');
  const senderId   = req.session.userId;
  const { receiverPhone, amount } = req.body;

  // Detect karo ki AJAX request hai ya normal form submit
  const wantsJson = (req.headers.accept || '').includes('application/json');

  const card = await ensureDemoCard(senderId);
  if (card.isFrozen) {
    if (wantsJson) return res.status(403).json({ ok: false, message: 'Your SafeBank card is frozen. Unfreeze it from Security before sending money.' });
    req.flash('error', 'Your SafeBank card is frozen. Unfreeze it from Security before sending money.');
    return res.redirect('/security');
  }

  const reference = generateReference('TRF');
  const risk      = await evaluateTransferRisk({ senderUserId: senderId, amount });

  // ── Large transfer: session mein store, JSON return karo ─────────────────
  if (amount > LARGE_TRANSFER_THRESHOLD) {
    req.session.pendingTransfer = {
      receiverPhone,
      amount,
      reference,
      riskFlag:    risk.riskFlag,
      riskReason:  risk.riskReason,
      initiatedAt: Date.now(),
    };
    await req.session.save();

    // Hamesha JSON — large transfer sirf AJAX ke through aata hai
    return res.json({ requiresVerification: true, amount });
  }

  // ── Normal transfer (≤ ₹5000): normal HTML form submit ───────────────────
  let transferOutTransaction;
  try {
    transferOutTransaction = await doTransfer({ senderId, receiverPhone, amount, reference, riskFlag: risk.riskFlag, riskReason: risk.riskReason });
  } catch (error) {
    if (wantsJson) return res.status(400).json({ ok: false, message: error.message });
    req.flash('error', error.message || 'Transfer could not be completed.');
    return res.redirect(redirectTo);
  }

  // Scratch card
  try {
    if (transferOutTransaction?._id) {
      const scratchCard = await generateScratchCard({
        userId:        senderId,
        transactionId: transferOutTransaction._id,
        amount,
      });
      if (scratchCard?._id) {
        req.session.pendingScratchCard = {
          id:           String(scratchCard._id),
          rewardType:   scratchCard.rewardType,
          rewardAmount: scratchCard.rewardAmount || 0,
        };
        await req.session.save();
      }
    }
  } catch (scratchErr) {
    console.error('Scratch card generation error:', scratchErr.message);
  }

  req.flash('success', `Transfer completed successfully. Reference: ${reference}`);
  return res.redirect(redirectTo);
});

module.exports = router;
