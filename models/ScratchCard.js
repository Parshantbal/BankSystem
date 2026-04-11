const mongoose = require('mongoose');

const scratchCardSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    transactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transaction',
      required: true,
    },
    rewardType: {
      type: String,
      enum: ['cashback', 'no_reward'],
      required: true,
    },
    rewardAmount: {
      type: Number,
      default: 0, // 0 if no_reward
    },
    isScratched: {
      type: Boolean,
      default: false,
    },
    isClaimed: {
      type: Boolean,
      default: false,
    },
    claimedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ScratchCard', scratchCardSchema);
