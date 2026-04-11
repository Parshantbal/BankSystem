const ScratchCard = require('../models/ScratchCard');

// ─── Reward config ────────────────────────────────────────────────────────────

const CASHBACK_CHANCE = 0.5; // 50% chance of cashback

const CASHBACK_TIERS = [
  { amount: 5,   weight: 40 }, // ₹5   — 40% of wins
  { amount: 10,  weight: 30 }, // ₹10  — 30% of wins
  { amount: 20,  weight: 20 }, // ₹20  — 20% of wins
  { amount: 50,  weight: 8  }, // ₹50  — 8%  of wins
  { amount: 100, weight: 2  }, // ₹100 — 2%  of wins (rare)
];

// ─── Weighted random cashback amount ─────────────────────────────────────────

function pickCashbackAmount() {
  const totalWeight = CASHBACK_TIERS.reduce((sum, t) => sum + t.weight, 0);
  let rand = Math.random() * totalWeight;

  for (const tier of CASHBACK_TIERS) {
    rand -= tier.weight;
    if (rand <= 0) return tier.amount;
  }

  return CASHBACK_TIERS[0].amount;
}

// ─── Generate scratch card after transaction ──────────────────────────────────

/**
 * Call this after every transfer.
 * Returns null if amount < 200 (not eligible).
 * Returns ScratchCard document otherwise.
 */
async function generateScratchCard({ userId, transactionId, amount }) {
  if (amount < 200) return null;

  // 1 card per transaction
  const existing = await ScratchCard.findOne({ transactionId });
  if (existing) return existing;

  const isWin = Math.random() < CASHBACK_CHANCE;

  const card = await ScratchCard.create({
    user: userId,
    transactionId,
    rewardType: isWin ? 'cashback' : 'no_reward',
    rewardAmount: isWin ? pickCashbackAmount() : 0,
  });

  return card;
}

// ─── Mark card as scratched ───────────────────────────────────────────────────

async function scratchCard(cardId, userId) {
  const card = await ScratchCard.findOne({ _id: cardId, user: userId });

  if (!card) return { ok: false, message: 'Scratch card not found.' };
  if (card.isScratched) return { ok: true, card }; // already scratched — show result

  card.isScratched = true;
  await card.save();

  return { ok: true, card };
}

// ─── Claim cashback into wallet ───────────────────────────────────────────────

async function claimCashback(cardId, userId) {
  const card = await ScratchCard.findOne({ _id: cardId, user: userId });

  if (!card) return { ok: false, message: 'Scratch card not found.' };
  if (!card.isScratched) return { ok: false, message: 'Scratch the card first.' };
  if (card.rewardType !== 'cashback') return { ok: false, message: 'No cashback on this card.' };
  if (card.isClaimed) return { ok: false, message: 'Cashback already claimed.' };
  if (new Date() > card.expiresAt) return { ok: false, message: 'This scratch card has expired.' };

  card.isClaimed = true;
  card.claimedAt = new Date();
  await card.save();

  return { ok: true, amount: card.rewardAmount };
}

// ─── Get all unclaimed scratch cards for a user ───────────────────────────────

async function getUserScratchCards(userId) {
  return ScratchCard.find({ user: userId })
    .sort({ createdAt: -1 })
    .limit(20);
}

module.exports = {
  generateScratchCard,
  scratchCard,
  claimCashback,
  getUserScratchCards,
};
