const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['topup_demo', 'transfer_in', 'transfer_out'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['success', 'blocked', 'pending'],
      default: 'success',
    },
    reference: {
      type: String,
      required: true,
      trim: true,
    },
    source: {
      type: String,
      enum: ['manual_topup', 'wallet_transfer'],
      required: true,
    },
    senderUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    receiverUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    riskFlag: {
      type: Boolean,
      default: false,
    },
    riskReason: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Transaction', transactionSchema);

