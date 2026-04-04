const mongoose = require('mongoose');

const faceEnrollmentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    deviceTokenHash: {
      type: String,
      required: true,
    },
    deviceLabel: {
      type: String,
      required: true,
      trim: true,
    },
    imagePath: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'removed'],
      default: 'active',
    },
    lastUsedAt: Date,
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('FaceEnrollment', faceEnrollmentSchema);
