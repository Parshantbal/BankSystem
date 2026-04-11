const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { isAuthenticated } = require('../middleware');
const { formatCurrency } = require('../util/helpers');



async function callGroq(systemPrompt, userMessage) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY not set in .env');

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 512,
      temperature: 0.7,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || 'Groq API request failed');
  }

  return data.choices?.[0]?.message?.content || 'No response received.';
}



router.post('/ai/chat', isAuthenticated, async (req, res) => {
  try {
    const message = String(req.body.message || '').trim();
    if (!message) return res.status(400).json({ ok: false, reply: 'Please enter a message.' });

    const user = await User.findById(req.session.userId);
    const recentTxns = await Transaction.find({
      $or: [
        { type: 'topup_demo', receiverUser: user._id },
        { type: 'transfer_out', senderUser: user._id },
        { type: 'transfer_in', receiverUser: user._id },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(5);

    const txnSummary = recentTxns
      .map((t) => `${t.type} of ${formatCurrency(t.amount)} on ${t.createdAt.toLocaleDateString('en-IN')}`)
      .join('\n') || 'No recent transactions.';

    const systemPrompt = `You are SafeBank AI — a friendly, concise banking assistant built into the SafeBank app.

Current user info:
- Name: ${user.fullName}
- Wallet balance: ${formatCurrency(user.walletBalance)}
- Phone: ${user.phone}
- Account status: ${user.status}

Recent transactions:
${txnSummary}

Instructions:
- Answer in 2-3 sentences max. Be helpful and friendly.
- For balance questions, tell the user their current balance.
- For transfer/send money requests, tell them to go to Payments page or use the voice command feature.
- For security questions, guide them to the Security page.
- Never ask for passwords or OTPs.
- Always respond in the same language the user writes in.
- If user writes in Hindi/Hinglish, reply in Hindi/Hinglish.`;

    const reply = await callGroq(systemPrompt, message);
    return res.json({ ok: true, reply });
  } catch (err) {
    console.error('AI chat error:', err.message);
    return res.status(500).json({ ok: false, reply: 'AI is not available right now. Please try again.' });
  }
});



router.post('/ai/command', isAuthenticated, async (req, res) => {
  try {
    const command = String(req.body.command || '').trim();
    if (!command) return res.status(400).json({ ok: false, message: 'No command received.' });

    const systemPrompt = `You are a banking command parser. Extract intent from user commands and return ONLY valid JSON with no extra text, no markdown, no code blocks.

Supported actions:
- send_money: requires amount (number) and phone (string, digits only)
- add_money: requires amount (number)
- freeze_card: no extra fields
- unfreeze_card: no extra fields
- go_to_payments: no extra fields
- go_to_security: no extra fields
- go_to_profile: no extra fields
- unknown: when command does not match

Return format (ONLY raw JSON, nothing else):
{"action":"action_name","amount":500,"phone":"9876543210","message":"short confirmation in same language as input"}

Examples:
Input: "Send 500 to 9876543210"
Output: {"action":"send_money","amount":500,"phone":"9876543210","message":"Sending ₹500 to 9876543210"}

Input: "Add 1000 rupees"
Output: {"action":"add_money","amount":1000,"message":"Adding ₹1000 to your wallet"}

Input: "Freeze my card"
Output: {"action":"freeze_card","message":"Freezing your card"}

Input: "Mera card freeze karo"
Output: {"action":"freeze_card","message":"Aapka card freeze ho raha hai"}

Input: "Payment page par jao"
Output: {"action":"go_to_payments","message":"Payments page par ja raha hun"}`;

    const raw = await callGroq(systemPrompt, command);

    let parsed;
    try {
      const clean = raw.replace(/```json|```/g, '').trim();
      parsed = JSON.parse(clean);
    } catch {
      return res.json({ ok: false, message: 'Command samajh nahi aaya. Try: "Send ₹500 to 9876543210"' });
    }

    return res.json({ ok: true, ...parsed });
  } catch (err) {
    console.error('AI command error:', err.message);
    return res.status(500).json({ ok: false, message: 'Command processing failed. Try again.' });
  }
});

module.exports = router;
