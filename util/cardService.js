const DemoCard = require('../models/DemoCard');
const { createMaskedCard } = require('./helpers');

async function ensureDemoCard(userId) {
  let card = await DemoCard.findOne({ user: userId });

  if (!card) {
    card = await DemoCard.create({ user: userId });
  }

  return card;
}

function generateVirtualCardState() {
  const card = createMaskedCard();
  return {
    isVirtualCardEnabled: true,
    maskedNumber: card.maskedNumber,
    maskedCvv: card.maskedCvv,
    lastRegeneratedAt: new Date(),
  };
}

module.exports = {
  ensureDemoCard,
  generateVirtualCardState,
};

