function startCountdown(countdownNode, seconds) {
  if (!countdownNode) {
    return;
  }

  if (countdownNode._countdownTimer) {
    window.clearInterval(countdownNode._countdownTimer);
  }

  let remaining = Number(seconds || 0);
  const valueNode = countdownNode.querySelector('span');

  if (valueNode) {
    valueNode.textContent = String(Math.max(remaining, 0));
  }

  countdownNode._countdownTimer = window.setInterval(() => {
    remaining -= 1;

    if (valueNode) {
      valueNode.textContent = String(Math.max(remaining, 0));
    }

    if (remaining <= 0) {
      countdownNode.textContent = 'You can request a new OTP now.';
      window.clearInterval(countdownNode._countdownTimer);
      countdownNode._countdownTimer = null;
    }
  }, 1000);
}

document.addEventListener('DOMContentLoaded', () => {
  const phoneInputs = document.querySelectorAll('[data-phone-field]');
  phoneInputs.forEach((input) => {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^\d+\-\s()]/g, '');
    });
  });

  const countdownNode = document.querySelector('[data-countdown]');
  if (countdownNode) {
    startCountdown(countdownNode, Number(countdownNode.dataset.countdown || 0));
  }

  window.SafeBankCountdown = {
    start: startCountdown,
  };
});
