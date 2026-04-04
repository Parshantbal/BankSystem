const express = require('express');
const mongoose = require('mongoose');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { isAuthenticated, validateAddMoney, validateTransfer } = require('../middleware');
const { ensureDemoCard } = require('../util/cardService');
const { generateReference, safeRedirect } = require('../util/helpers');
const { evaluateTransferRisk } = require('../util/riskEngine');

const router = express.Router();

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

async function transferWithoutMongoTransaction({
  senderId,
  receiverPhone,
  amount,
  reference,
  riskFlag,
  riskReason,
}) {
  const sender = await User.findOne({ _id: senderId, status: 'active' });
  if (!sender) {
    throw new Error('Your session expired. Please log in again.');
  }

  const receiver = await User.findOne({ phone: receiverPhone, phoneVerified: true, status: 'active' });
  if (!receiver) {
    throw new Error('Receiver account was not found.');
  }

  if (String(sender._id) === String(receiver._id)) {
    throw new Error('You cannot send money to yourself.');
  }

  if (sender.walletBalance < amount) {
    throw new Error('Insufficient balance for this transfer.');
  }

  sender.walletBalance -= amount;
  receiver.walletBalance += amount;

  await sender.save();
  await receiver.save();

  await Transaction.create([
    {
      type: 'transfer_out',
      amount,
      status: 'success',
      reference,
      source: 'wallet_transfer',
      senderUser: sender._id,
      receiverUser: receiver._id,
      riskFlag,
      riskReason,
    },
    {
      type: 'transfer_in',
      amount,
      status: 'success',
      reference,
      source: 'wallet_transfer',
      senderUser: sender._id,
      receiverUser: receiver._id,
      riskFlag,
      riskReason,
    },
  ]);
}

router.post('/transfer', isAuthenticated, validateTransfer, async (req, res) => {
  const redirectTo = safeRedirect(req.body.redirectTo, '/payments');
  const senderId = req.session.userId;
  const { receiverPhone, amount } = req.body;

  const card = await ensureDemoCard(senderId);
  if (card.isFrozen) {
    req.flash('error', 'Your SafeBank card is frozen. Unfreeze it from Security before sending money.');
    return res.redirect('/security');
  }

  const reference = generateReference('TRF');
  const risk = await evaluateTransferRisk({
    senderUserId: senderId,
    amount,
  });

  let session;

  try {
    session = await mongoose.startSession();
    session.startTransaction();

    const sender = await User.findOne({ _id: senderId, status: 'active' }).session(session);
    const receiver = await User.findOne({
      phone: receiverPhone,
      phoneVerified: true,
      status: 'active',
    }).session(session);

    if (!sender) {
      throw new Error('Your session expired. Please log in again.');
    }

    if (!receiver) {
      throw new Error('Receiver account was not found.');
    }

    if (String(sender._id) === String(receiver._id)) {
      throw new Error('You cannot send money to yourself.');
    }

    if (sender.walletBalance < amount) {
      throw new Error('Insufficient balance for this transfer.');
    }

    sender.walletBalance -= amount;
    receiver.walletBalance += amount;

    await sender.save({ session });
    await receiver.save({ session });
    await Transaction.create(
      [
        {
          type: 'transfer_out',
          amount,
          status: 'success',
          reference,
          source: 'wallet_transfer',
          senderUser: sender._id,
          receiverUser: receiver._id,
          riskFlag: risk.riskFlag,
          riskReason: risk.riskReason,
        },
        {
          type: 'transfer_in',
          amount,
          status: 'success',
          reference,
          source: 'wallet_transfer',
          senderUser: sender._id,
          receiverUser: receiver._id,
          riskFlag: risk.riskFlag,
          riskReason: risk.riskReason,
        },
      ],
      { session }
    );

    await session.commitTransaction();
  } catch (error) {
    if (session) {
      await session.abortTransaction().catch(() => {});
    }

    const transactionSupportError =
      /Transaction numbers are only allowed on a replica set/.test(error.message) ||
      /replica set/.test(error.message);

    if (transactionSupportError) {
      try {
        await transferWithoutMongoTransaction({
          senderId,
          receiverPhone,
          amount,
          reference,
          riskFlag: risk.riskFlag,
          riskReason: risk.riskReason,
        });
      } catch (fallbackError) {
        req.flash('error', fallbackError.message || 'Transfer could not be completed.');
        return res.redirect(redirectTo);
      }
    } else {
      req.flash('error', error.message || 'Transfer could not be completed.');
      return res.redirect(redirectTo);
    }
  } finally {
    if (session) {
      session.endSession();
    }
  }

  req.flash('success', `Transfer completed successfully. Reference ${reference}.`);
  return res.redirect(redirectTo);
});

module.exports = router;
