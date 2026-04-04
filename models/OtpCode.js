const mongoose = require('mongoose');

const otpCodeSchema = new mongoose.Schema(
  {
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    purpose: {
      type: String,
      enum: ['signup', 'login', 'password_reset'],
      required: true,
    },
    codeHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
    attemptsLeft: {
      type: Number,
      default: 5,
      min: 0,
    },
    consumedAt: Date,
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('OtpCode', otpCodeSchema);
