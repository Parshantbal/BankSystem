const Transaction = require('../models/Transaction');

async function evaluateTransferRisk({ senderUserId, amount }) {
  const reasons = [];
  const windowStart = new Date(Date.now() - 30 * 60 * 1000);
  const recentTransfers = await Transaction.countDocuments({
    senderUser: senderUserId,
    type: 'transfer_out',
    createdAt: { $gte: windowStart },
  });

  if (amount >= 15000) {
    reasons.push('High-value transfer');
  }

  if (recentTransfers >= 3) {
    reasons.push('Repeated transfers in 30 minutes');
  }

  return {
    riskFlag: reasons.length > 0,
    riskReason: reasons.join(' • '),
  };
}

module.exports = {
  evaluateTransferRisk,
};

