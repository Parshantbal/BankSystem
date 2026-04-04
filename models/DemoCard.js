const mongoose = require('mongoose');

const demoCardSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    isFrozen: {
      type: Boolean,
      default: false,
    },
    isVirtualCardEnabled: {
      type: Boolean,
      default: false,
    },
    maskedNumber: String,
    maskedCvv: String,
    lastRegeneratedAt: Date,
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('DemoCard', demoCardSchema);

