const BUTTON_ICONS = {
  confirm:
    '<svg class="button-icon" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
  spinner:
    '<svg class="button-icon button-icon--spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0"/></svg>',
};

document.addEventListener('DOMContentLoaded', () => {
  initRevealAnimations();
  initAuthTabs();
  initForgotPasswordTabs();
  initAnalyticsBars();
  initDashboardBalanceGuard();
  initAiWidget();
  initScratchRewardModal();
  initTransferVerification();
  initScratchListClaims();
  initScratchCardCanvas();
});

function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

function formatInr(value) {
  const amount = Number(value) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function animateCount(id, target, duration) {
  const el = document.getElementById(id);
  if (!el) return;

  const start = performance.now();

  const step = (now) => {
    const progress = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(eased * target).toLocaleString('en-IN');
    if (progress < 1) {
      window.requestAnimationFrame(step);
    }
  };

  window.requestAnimationFrame(step);
}

function initRevealAnimations() {
  const revealItems = qsa('[data-reveal]');
  if (!revealItems.length || typeof IntersectionObserver === 'undefined') {
    revealItems.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.1 }
  );

  revealItems.forEach((item, index) => {
    item.style.transitionDelay = `${index * 60}ms`;
    observer.observe(item);
  });
}

function initTabbedPanels(groupSelector, buttonSelector, panelSelector, onChange) {
  qsa(groupSelector).forEach((group) => {
    const buttons = qsa(buttonSelector, group);
    const panels = qsa(panelSelector, group.parentElement || document);
    const defaultTab = group.dataset.defaultTab || (buttons[0] && buttons[0].dataset.tabKey) || '';

    const activateTab = (tabKey) => {
      buttons.forEach((button) => {
        button.classList.toggle('active', button.dataset.tabKey === tabKey);
      });

      panels.forEach((panel) => {
        panel.hidden = panel.dataset.tabPanel !== tabKey;
      });

      if (typeof onChange === 'function') {
        onChange(tabKey, group);
      }
    };

    buttons.forEach((button) => {
      button.addEventListener('click', () => activateTab(button.dataset.tabKey));
    });

    activateTab(defaultTab);
  });
}

function initAuthTabs() {
  qsa('[data-auth-tab-group]').forEach((group) => {
    qsa('[data-auth-tab-button]', group).forEach((button) => {
      button.dataset.tabKey = button.dataset.authTabButton;
    });
  });

  qsa('[data-auth-tab-panel]').forEach((panel) => {
    panel.dataset.tabPanel = panel.dataset.authTabPanel;
  });

  initTabbedPanels('[data-auth-tab-group]', '[data-auth-tab-button]', '[data-auth-tab-panel]');
}

function initForgotPasswordTabs() {
  qsa('[data-forgot-tab-group]').forEach((group) => {
    qsa('[data-forgot-tab-button]', group).forEach((button) => {
      button.dataset.tabKey = button.dataset.forgotTabButton;
    });
  });

  qsa('[data-forgot-tab-panel]').forEach((panel) => {
    panel.dataset.tabPanel = panel.dataset.forgotTabPanel;
  });

  initTabbedPanels(
    '[data-forgot-tab-group]',
    '[data-forgot-tab-button]',
    '[data-forgot-tab-panel]',
    (tabKey) => {
      const phoneField = document.getElementById('field-phone');
      const emailField = document.getElementById('field-email');
      const phoneInput = document.getElementById('input-phone');
      const emailInput = document.getElementById('input-email');

      if (!phoneField || !emailField || !phoneInput || !emailInput) return;

      const usePhone = tabKey === 'phone';
      phoneField.hidden = !usePhone;
      emailField.hidden = usePhone;
      phoneInput.required = usePhone;
      emailInput.required = !usePhone;

      if (usePhone) {
        emailInput.value = '';
      } else {
        phoneInput.value = '';
      }
    }
  );
}

function initAnalyticsBars() {
  qsa('[data-chart-height]').forEach((bar) => {
    bar.style.height = bar.dataset.chartHeight || '0';
  });
}

function initDashboardBalanceGuard() {
  const overlay = document.getElementById('balOverlay');
  const openButton = document.querySelector('[data-balance-open]');
  const hideButton = document.querySelector('[data-balance-hide]');
  const closeButton = document.querySelector('[data-balance-close]');
  const submitButton = document.querySelector('[data-balance-submit]');
  const eyeButton = document.querySelector('[data-balance-eye]');
  const passwordInput = document.getElementById('bmPwInput');
  const errorEl = document.getElementById('bmErr');
  const eyeOpen = document.getElementById('bmEyeOpen');
  const eyeShut = document.getElementById('bmEyeShut');
  const hiddenBlock = document.getElementById('balHidden');
  const shownBlock = document.getElementById('balShown');
  const inflowHidden = document.getElementById('metHiddenIn');
  const inflowShown = document.getElementById('metShownIn');
  const outflowHidden = document.getElementById('metHiddenOut');
  const outflowShown = document.getElementById('metShownOut');

  if (
    overlay &&
    openButton &&
    hideButton &&
    closeButton &&
    submitButton &&
    eyeButton &&
    passwordInput &&
    errorEl &&
    eyeOpen &&
    eyeShut &&
    hiddenBlock &&
    shownBlock &&
    inflowHidden &&
    inflowShown &&
    outflowHidden &&
    outflowShown
  ) {
    const defaultButtonHtml = submitButton.innerHTML;

    const setBalanceVisible = (visible) => {
      hiddenBlock.hidden = visible;
      shownBlock.hidden = !visible;
      inflowHidden.hidden = visible;
      inflowShown.hidden = !visible;
      outflowHidden.hidden = visible;
      outflowShown.hidden = !visible;
    };

    const resetModal = () => {
      passwordInput.value = '';
      passwordInput.type = 'password';
      errorEl.textContent = '';
      submitButton.disabled = false;
      submitButton.innerHTML = defaultButtonHtml;
      submitButton.classList.remove('is-success');
      eyeOpen.hidden = false;
      eyeShut.hidden = true;
    };

    const openModal = () => {
      resetModal();
      overlay.classList.add('bm-open');
      document.body.style.overflow = 'hidden';
      window.setTimeout(() => passwordInput.focus(), 220);
    };

    const closeModal = () => {
      overlay.classList.remove('bm-open');
      document.body.style.overflow = '';
    };

    const togglePassword = () => {
      const showPassword = passwordInput.type === 'password';
      passwordInput.type = showPassword ? 'text' : 'password';
      eyeOpen.hidden = showPassword;
      eyeShut.hidden = !showPassword;
    };

    const submitPassword = async () => {
      const password = passwordInput.value.trim();
      errorEl.textContent = '';

      if (!password) {
        errorEl.textContent = 'Please enter your password.';
        passwordInput.focus();
        return;
      }

      submitButton.disabled = true;
      submitButton.innerHTML = `${BUTTON_ICONS.spinner} Verifying...`;

      try {
        const response = await fetch('/verify-balance-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        const data = await response.json();

        if (data.ok) {
          closeModal();
          setBalanceVisible(true);
          return;
        }

        errorEl.textContent = data.message || 'Incorrect password.';
        submitButton.disabled = false;
        submitButton.innerHTML = defaultButtonHtml;
        passwordInput.select();
      } catch (error) {
        errorEl.textContent = 'Something went wrong. Please try again.';
        submitButton.disabled = false;
        submitButton.innerHTML = defaultButtonHtml;
      }
    };

    openButton.addEventListener('click', openModal);
    hideButton.addEventListener('click', () => setBalanceVisible(false));
    closeButton.addEventListener('click', closeModal);
    eyeButton.addEventListener('click', togglePassword);
    submitButton.addEventListener('click', submitPassword);
    passwordInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      submitPassword();
    });
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) {
        closeModal();
      }
    });
  }

  const barsEl = document.getElementById('sbBars');
  if (!barsEl || barsEl.dataset.ready === 'true') return;

  barsEl.dataset.ready = 'true';
  const barData = [38, 52, 45, 61, 74, 58, 43];
  const maxValue = Math.max(...barData);

  barData.forEach((value, index) => {
    const bar = document.createElement('div');
    bar.className = `community-bar${index === 6 ? ' community-bar--today' : ''}`;
    bar.style.height = '0';
    barsEl.appendChild(bar);
    window.setTimeout(() => {
      bar.style.height = `${Math.round((value / maxValue) * 52)}px`;
    }, 120 + index * 70);
  });

  animateCount('sbUserCount', 12847, 1600);
  animateCount('sbTxCount', 3284, 1200);
  animateCount('sbNewToday', 143, 900);
}

function initAiWidget() {
  const widget = document.getElementById('sbAiWidget');
  if (!widget) return;

  const panel = document.getElementById('sbAiPanel');
  const chatTab = document.getElementById('sbChatTab');
  const commandTab = document.getElementById('sbCommandTab');
  const messages = document.getElementById('sbMessages');
  const messageInput = document.getElementById('sbMsgInput');
  const commandInput = document.getElementById('sbCmdInput');
  const commandResult = document.getElementById('sbCommandResult');
  const voiceButton = document.getElementById('sbVoiceBtn');

  if (!panel || !chatTab || !commandTab || !messages || !messageInput || !commandInput || !commandResult || !voiceButton) {
    return;
  }

  const togglePanel = () => {
    panel.classList.toggle('open');
  };

  const switchTab = (tab) => {
    const showChat = tab === 'chat';
    chatTab.hidden = !showChat;
    commandTab.hidden = showChat;
    qsa('[data-ai-tab-button]', widget).forEach((button) => {
      button.classList.toggle('active', button.dataset.aiTabButton === tab);
    });
  };

  const appendMessage = (text, role) => {
    const wrapper = document.createElement('div');
    wrapper.className = `sbai-msg sbai-msg--${role}`;
    const bubble = document.createElement('div');
    bubble.className = 'sbai-bubble';
    bubble.textContent = text;
    wrapper.appendChild(bubble);
    messages.appendChild(wrapper);
    messages.scrollTop = messages.scrollHeight;
    return wrapper;
  };

  const showTyping = () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'sbai-msg sbai-msg--ai';
    wrapper.id = 'sbTyping';
    wrapper.innerHTML = '<div class="sbai-bubble sbai-typing"><span></span><span></span><span></span></div>';
    messages.appendChild(wrapper);
    messages.scrollTop = messages.scrollHeight;
  };

  const renderCommandResult = ({ tone, message, actions = [] }) => {
    commandResult.hidden = false;
    commandResult.className = `sbai-result sbai-result--${tone}`;
    commandResult.innerHTML = '';

    if (tone === 'pending') {
      const pending = document.createElement('em');
      pending.className = 'sbai-processing';
      pending.textContent = message;
      commandResult.appendChild(pending);
      return;
    }

    const text = document.createElement('div');
    text.textContent = message;
    commandResult.appendChild(text);

    if (!actions.length) return;

    const actionRow = document.createElement('div');
    actionRow.className = 'sbai-result-action';

    actions.forEach((action) => {
      const link = document.createElement('a');
      link.href = action.href;
      link.textContent = action.label;
      actionRow.appendChild(link);
    });

    commandResult.appendChild(actionRow);
  };

  const sendAiMessage = async () => {
    const text = messageInput.value.trim();
    if (!text) return;

    messageInput.value = '';
    appendMessage(text, 'user');
    showTyping();

    try {
      const response = await fetch('/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const data = await response.json();
      document.getElementById('sbTyping')?.remove();
      appendMessage(data.reply || 'Something went wrong.', 'ai');
    } catch (error) {
      document.getElementById('sbTyping')?.remove();
      appendMessage('AI connection is unavailable right now. Please try again.', 'ai');
    }
  };

  const sendAiCommand = async () => {
    const command = commandInput.value.trim();
    if (!command) return;

    commandInput.value = '';
    renderCommandResult({ tone: 'pending', message: 'Processing...' });

    try {
      const response = await fetch('/ai/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command }),
      });
      const data = await response.json();

      if (!data.ok) {
        renderCommandResult({
          tone: 'error',
          message: data.message || 'Command was not understood.',
        });
        return;
      }

      const actionLookup = {
        send_money: {
          href: `/payments?receiverPhone=${encodeURIComponent(data.phone || '')}&amount=${data.amount || ''}`,
          label: 'Go to Payments →',
        },
        add_money: { href: '/payments', label: 'Go to Payments →' },
        freeze_card: { href: '/security', label: 'Open Security →' },
        unfreeze_card: { href: '/security', label: 'Open Security →' },
        go_to_payments: { href: '/payments', label: 'Payments →' },
        go_to_security: { href: '/security', label: 'Security →' },
        go_to_profile: { href: '/profile', label: 'Profile →' },
      };

      const action = actionLookup[data.action];
      renderCommandResult({
        tone: action ? 'success' : 'neutral',
        message: data.message || 'Done!',
        actions: action ? [action] : [],
      });
    } catch (error) {
      renderCommandResult({
        tone: 'error',
        message: 'Command could not be processed. Please try again.',
      });
    }
  };

  const startVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      window.alert('Voice recognition is not supported in this browser. Please use Chrome.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    voiceButton.classList.add('listening');

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      commandInput.value = transcript;
      voiceButton.classList.remove('listening');
      sendAiCommand();
    };

    recognition.onerror = () => voiceButton.classList.remove('listening');
    recognition.onend = () => voiceButton.classList.remove('listening');
    recognition.start();
  };

  qsa('[data-ai-toggle]', widget).forEach((button) => {
    button.addEventListener('click', togglePanel);
  });

  qsa('[data-ai-tab-button]', widget).forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.aiTabButton));
  });

  qsa('[data-ai-example]', widget).forEach((button) => {
    button.addEventListener('click', () => {
      commandInput.value = button.dataset.aiExample || '';
      sendAiCommand();
    });
  });

  document.querySelector('[data-ai-send-message]')?.addEventListener('click', sendAiMessage);
  document.querySelector('[data-ai-send-command]')?.addEventListener('click', sendAiCommand);
  document.querySelector('[data-ai-voice]')?.addEventListener('click', startVoice);

  messageInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    sendAiMessage();
  });

  commandInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    sendAiCommand();
  });

  switchTab('chat');
}

function initScratchRewardModal() {
  const overlay = document.getElementById('scOverlay');
  if (!overlay) return;

  const modal = document.getElementById('scModal');
  const resultEl = document.getElementById('scResult');
  const footer = document.getElementById('scFooter');
  const claimWrap = document.getElementById('scClaimWrap');
  const claimBtn = document.getElementById('scClaimBtn');
  const claimedMsg = document.getElementById('scClaimedMsg');

  if (!modal || !resultEl || !footer || !claimWrap || !claimBtn || !claimedMsg) return;

  const state = {
    cardId: null,
    rewardType: null,
    rewardAmount: 0,
    drawing: false,
    revealed: false,
    lastCheck: 0,
  };

  const closeModal = () => {
    overlay.classList.remove('is-open');
    document.body.style.overflow = '';
  };

  const resetFooter = () => {
    footer.hidden = true;
    footer.classList.remove('is-visible');
    claimWrap.hidden = true;
    claimedMsg.hidden = true;
    claimedMsg.textContent = '';
    claimBtn.disabled = false;
    claimBtn.textContent = 'Add Cashback to Wallet';
  };

  const buildResult = () => {
    resultEl.className = `sc-result sc-result--${state.rewardType === 'cashback' ? 'cashback' : 'empty'}`;
    resultEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'sc-result-card';

    const icon = document.createElement('div');
    icon.className = 'sc-result-icon';
    icon.textContent = state.rewardType === 'cashback' ? '🎉' : '✨';
    card.appendChild(icon);

    const eyebrow = document.createElement('div');
    eyebrow.className = 'sc-result-eyebrow';
    eyebrow.textContent = state.rewardType === 'cashback' ? 'Cashback Won' : 'Better Luck Next Time';
    card.appendChild(eyebrow);

    const value = document.createElement('div');
    value.className = 'sc-result-value';
    value.textContent = state.rewardType === 'cashback' ? formatInr(state.rewardAmount) : 'Keep Transferring!';
    card.appendChild(value);

    const note = document.createElement('div');
    note.className = 'sc-result-note';
    note.textContent =
      state.rewardType === 'cashback'
        ? 'Claim it to your wallet below'
        : 'Every ₹200+ transfer earns a new card';
    card.appendChild(note);

    resultEl.appendChild(card);
  };

  const getCanvas = () => {
    const currentCanvas = document.getElementById('scCanvas');
    const newCanvas = currentCanvas.cloneNode(false);
    currentCanvas.replaceWith(newCanvas);
    return newCanvas;
  };

  const openModal = () => {
    resetFooter();
    state.revealed = false;
    state.drawing = false;
    state.lastCheck = 0;
    buildResult();
    overlay.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    window.requestAnimationFrame(() => window.requestAnimationFrame(initCanvas));
  };

  const getScratchPosition = (event, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const point = event.touches ? event.touches[0] : event;
    return {
      x: (point.clientX - rect.left) * scaleX,
      y: (point.clientY - rect.top) * scaleY,
    };
  };

  const checkReveal = (ctx, canvas, force) => {
    if (state.revealed) return;

    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const step = force ? 4 : 8;
    let transparent = 0;
    let checked = 0;

    for (let index = 3; index < data.length; index += 4 * step) {
      if (data[index] < 10) transparent += 1;
      checked += 1;
    }

    if (transparent / checked > 0.45) {
      fullReveal(canvas);
    }
  };

  const scratch = (event, ctx, canvas) => {
    if (!state.drawing || state.revealed) return;

    const point = getScratchPosition(event, canvas);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(point.x, point.y, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const now = Date.now();
    if (now - state.lastCheck > 400) {
      state.lastCheck = now;
      checkReveal(ctx, canvas, false);
    }
  };

  const spawnConfetti = () => {
    const colors = ['#185fa5', '#1f9a63', '#f0c040', '#e05555', '#2f83d5', '#f0a83c'];

    for (let index = 0; index < 44; index += 1) {
      const piece = document.createElement('div');
      const size = 5 + Math.random() * 8;
      piece.className = 'sc-confetti';
      piece.style.setProperty('--sc-confetti-size', `${size}px`);
      piece.style.setProperty('--sc-confetti-left', `${10 + Math.random() * 80}%`);
      piece.style.setProperty('--sc-confetti-top', `${30 + Math.random() * 20}%`);
      piece.style.setProperty('--sc-confetti-delay', `${Math.random() * 0.3}s`);
      piece.style.setProperty('--sc-confetti-duration', `${0.7 + Math.random() * 0.9}s`);
      piece.style.setProperty('--sc-confetti-color', colors[Math.floor(Math.random() * colors.length)]);
      piece.style.setProperty('--sc-confetti-radius', Math.random() > 0.5 ? '50%' : '3px');
      modal.appendChild(piece);
      window.setTimeout(() => piece.remove(), 2200);
    }
  };

  const fullReveal = (canvas) => {
    if (state.revealed) return;

    state.revealed = true;
    canvas.classList.add('is-cleared');
    window.setTimeout(() => {
      canvas.hidden = true;
    }, 500);

    footer.hidden = false;
    footer.classList.add('is-visible');

    if (state.rewardType === 'cashback') {
      claimWrap.hidden = false;
      claimBtn.textContent = `Add ${formatInr(state.rewardAmount)} to Wallet`;
      spawnConfetti();
    }
  };

  const initCanvas = () => {
    const canvas = getCanvas();
    const container = canvas.parentElement;
    canvas.hidden = false;
    canvas.classList.remove('is-cleared');

    const rect = container.getBoundingClientRect();
    canvas.width = rect.width || 352;
    canvas.height = rect.height || 190;

    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;

    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#1a2744');
    gradient.addColorStop(0.5, '#243459');
    gradient.addColorStop(1, '#162038');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = '#f0c060';
    ctx.lineWidth = 10;
    for (let x = -height; x < width + height; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height, height);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#c8d8f0';
    ctx.font = '700 11px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('S A F E B A N K', width / 2, height / 2 - 26);
    ctx.restore();

    ctx.save();
    const gold = ctx.createLinearGradient(0, height / 2 - 10, 0, height / 2 + 14);
    gold.addColorStop(0, '#f5d06a');
    gold.addColorStop(1, '#c8960a');
    ctx.fillStyle = gold;
    ctx.font = '800 20px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦ Scratch Here ✦', width / 2, height / 2 + 4);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#a8c0e0';
    ctx.font = '500 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Drag to reveal your reward', width / 2, height / 2 + 26);
    ctx.restore();

    const startDraw = (event) => {
      state.drawing = true;
      scratch(event, ctx, canvas);
    };

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', (event) => scratch(event, ctx, canvas));
    canvas.addEventListener('mouseup', () => {
      state.drawing = false;
      checkReveal(ctx, canvas, true);
    });
    canvas.addEventListener('mouseleave', () => {
      state.drawing = false;
    });
    canvas.addEventListener('touchstart', (event) => {
      event.preventDefault();
      startDraw(event);
    }, { passive: false });
    canvas.addEventListener('touchmove', (event) => {
      event.preventDefault();
      scratch(event, ctx, canvas);
    }, { passive: false });
    canvas.addEventListener('touchend', (event) => {
      event.preventDefault();
      state.drawing = false;
      checkReveal(ctx, canvas, true);
    }, { passive: false });
  };

  const claimReward = async () => {
    claimBtn.disabled = true;
    claimBtn.textContent = 'Adding...';

    try {
      const response = await fetch(`/scratch-card/${state.cardId}/claim`, { method: 'POST' });
      const data = await response.json();

      if (!data.ok) {
        claimBtn.disabled = false;
        claimBtn.textContent = `Add ${formatInr(state.rewardAmount)} to Wallet`;
        window.alert(data.message || 'Could not claim. Try again.');
        return;
      }

      claimWrap.hidden = true;
      claimedMsg.hidden = false;
      claimedMsg.textContent = `✓ ${formatInr(state.rewardAmount)} cashback added to your wallet!`;
    } catch (error) {
      claimBtn.disabled = false;
      claimBtn.textContent = `Add ${formatInr(state.rewardAmount)} to Wallet`;
    }
  };

  qsa('[data-scratch-close]', overlay).forEach((button) => {
    button.addEventListener('click', closeModal);
  });
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      closeModal();
    }
  });
  claimBtn.addEventListener('click', claimReward);

  fetch('/scratch-card/pending')
    .then((response) => response.json())
    .then((data) => {
      if (!data.card) return;
      state.cardId = data.card.id;
      state.rewardType = data.card.rewardType;
      state.rewardAmount = data.card.rewardAmount || 0;
      openModal();
    })
    .catch((error) => {
      console.error(error);
    });
}

function initTransferVerification() {
  const overlay = document.getElementById('transferVerifyOverlay');
  if (!overlay) return;

  const amountEl = document.getElementById('tvAmount');
  const timerEl = document.getElementById('tvTimer');
  const timerBar = document.getElementById('tvTimerBar');
  const input = document.getElementById('tvOtpInput');
  const errorEl = document.getElementById('tvError');
  const verifyBtn = document.getElementById('tvVerifyBtn');
  const resendBtn = document.getElementById('tvResendBtn');
  const defaultButtonHtml = verifyBtn ? verifyBtn.innerHTML : '';

  if (!amountEl || !timerEl || !timerBar || !input || !errorEl || !verifyBtn || !resendBtn) {
    return;
  }

  let timerInterval = null;
  let secondsLeft = 60;

  const setErrorState = (message, tone = 'danger') => {
    errorEl.textContent = message;
    errorEl.hidden = !message;
    errorEl.classList.remove('tv-error--danger', 'tv-error--success');
    if (message) {
      errorEl.classList.add(tone === 'success' ? 'tv-error--success' : 'tv-error--danger');
    }
  };

  const updateTimerDisplay = () => {
    const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const seconds = String(secondsLeft % 60).padStart(2, '0');
    timerEl.textContent = `${minutes}:${seconds}`;
    timerBar.style.width = `${(secondsLeft / 60) * 100}%`;
    timerBar.classList.toggle('is-warning', secondsLeft <= 25 && secondsLeft > 10);
    timerBar.classList.toggle('is-danger', secondsLeft <= 10);
    timerEl.classList.toggle('is-warning', secondsLeft <= 25 && secondsLeft > 10);
    timerEl.classList.toggle('is-danger', secondsLeft <= 10);
  };

  const closeModal = () => {
    overlay.classList.remove('tv-open');
    document.body.style.overflow = '';
    window.clearInterval(timerInterval);
  };

  const resetButton = () => {
    verifyBtn.disabled = false;
    verifyBtn.innerHTML = defaultButtonHtml;
    verifyBtn.classList.remove('is-success');
  };

  const startTimer = () => {
    window.clearInterval(timerInterval);
    updateTimerDisplay();
    timerInterval = window.setInterval(() => {
      secondsLeft -= 1;
      updateTimerDisplay();

      if (secondsLeft > 0) return;

      window.clearInterval(timerInterval);
      verifyBtn.disabled = true;
      verifyBtn.innerHTML = 'Time expired';
      setErrorState('Time expired. Please cancel and try again.');
      resendBtn.hidden = false;
    }, 1000);
  };

  const sendTransferOtp = async () => {
    try {
      const response = await fetch('/wallet/transfer/send-verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await response.json();

      if (!data.ok) {
        setErrorState(data.message || 'Could not send OTP.');
        return;
      }

      setErrorState(`OTP sent to ${data.maskedEmail}`, 'success');
      window.setTimeout(() => {
        if (errorEl.textContent.startsWith('OTP sent')) {
          setErrorState('');
        }
      }, 4000);
    } catch (error) {
      console.error('[TransferVerify] sendOtp error:', error);
    }
  };

  const openModal = (amount) => {
    secondsLeft = 60;
    amountEl.textContent = formatInr(amount);
    input.value = '';
    resendBtn.hidden = true;
    setErrorState('');
    resetButton();
    overlay.classList.add('tv-open');
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => input.focus(), 240);
    startTimer();
    sendTransferOtp();
  };

  const resendTransferOtp = async () => {
    secondsLeft = 60;
    resendBtn.hidden = true;
    resetButton();
    startTimer();
    await sendTransferOtp();
  };

  const submitTransferVerify = async () => {
    const code = input.value.trim();
    if (code.length !== 6) {
      setErrorState('Please enter the 6-digit OTP.');
      input.focus();
      return;
    }

    verifyBtn.disabled = true;
    verifyBtn.innerHTML = `${BUTTON_ICONS.spinner} Verifying...`;
    setErrorState('');

    try {
      const response = await fetch('/wallet/transfer/verify-and-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();

      if (!data.ok) {
        setErrorState(data.message || 'Incorrect OTP. Please try again.');
        verifyBtn.disabled = false;
        verifyBtn.innerHTML = defaultButtonHtml;
        input.select();
        return;
      }

      window.clearInterval(timerInterval);
      verifyBtn.classList.add('is-success');
      verifyBtn.innerHTML = `${BUTTON_ICONS.confirm} Transfer complete!`;
      window.setTimeout(() => {
        closeModal();
        window.location.href = '/payments';
      }, 800);
    } catch (error) {
      setErrorState('Something went wrong. Please try again.');
      verifyBtn.disabled = false;
      verifyBtn.innerHTML = defaultButtonHtml;
    }
  };

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      closeModal();
    }
  });

  document.querySelector('[data-transfer-verify-cancel]')?.addEventListener('click', closeModal);
  document.querySelector('[data-transfer-verify-submit]')?.addEventListener('click', submitTransferVerify);
  document.querySelector('[data-transfer-verify-resend]')?.addEventListener('click', resendTransferOtp);

  input.addEventListener('input', () => {
    input.value = input.value.replace(/[^0-9]/g, '');
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    submitTransferVerify();
  });

  qsa('[data-transfer-guard-form]').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      const amountInput = form.querySelector('input[name="amount"]');
      if (!amountInput) return;

      const amount = parseFloat(amountInput.value || '0');
      if (Number.isNaN(amount) || amount <= 25000) return;

      event.preventDefault();
      const params = new URLSearchParams(new FormData(form));

      try {
        const response = await fetch(form.action || '/wallet/transfer', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: params.toString(),
        });

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          window.location.href = '/payments';
          return;
        }

        const data = await response.json();
        if (data.requiresVerification) {
          openModal(data.amount);
        } else if (data.ok === false) {
          window.alert(data.message || 'Transfer failed. Please try again.');
        } else {
          window.location.href = '/payments';
        }
      } catch (error) {
        console.error('[TransferGuard]', error);
        window.alert('Something went wrong. Please try again.');
      }
    });
  });

  window.openTransferVerifyModal = openModal;
  window.closeTransferVerifyModal = closeModal;
}

function initScratchListClaims() {
  const toast = document.getElementById('claimToast');
  if (!toast) return;

  let hideToastTimer = null;

  const showToast = (message, isError = false) => {
    toast.textContent = message;
    toast.classList.toggle('is-error', isError);
    toast.classList.add('is-visible');
    window.clearTimeout(hideToastTimer);
    hideToastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 3000);
  };

  qsa('[data-claim-card]').forEach((button) => {
    button.addEventListener('click', async () => {
      const amount = Number(button.dataset.amount || 0);
      const cardId = button.dataset.cardId;
      const card = button.closest('.scratch-list-card');
      const badge = card ? card.querySelector('.scratch-list-badge') : null;

      button.disabled = true;
      button.textContent = 'Adding...';

      try {
        const response = await fetch(`/scratch-card/${cardId}/claim`, { method: 'POST' });
        const data = await response.json();

        if (!data.ok) {
          button.disabled = false;
          button.textContent = `Add ${formatInr(amount)} to Wallet`;
          showToast(data.message || 'Could not claim. Try again.', true);
          return;
        }

        if (badge) {
          badge.textContent = '✓ Claimed';
          badge.classList.remove('scratch-list-badge--pending', 'scratch-list-badge--empty');
          badge.classList.add('scratch-list-badge--claimed');
        }

        button.remove();
        showToast(`✓ ${formatInr(amount)} added to your wallet!`);
      } catch (error) {
        button.disabled = false;
        button.textContent = `Add ${formatInr(amount)} to Wallet`;
      }
    });
  });
}

function initScratchCardCanvas() {
  const shell = document.querySelector('[data-scratch-card-shell]');
  const canvas = document.getElementById('scratchCanvas');
  if (!shell || !canvas) return;

  const cardId = shell.dataset.cardId;
  const ctx = canvas.getContext('2d');
  const totalPixels = canvas.width * canvas.height;
  let isDrawing = false;
  let revealed = false;

  ctx.fillStyle = '#B0BEC5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#90A4AE';
  ctx.font = 'bold 13px sans-serif';
  for (let y = 20; y < canvas.height; y += 40) {
    for (let x = 10; x < canvas.width; x += 120) {
      ctx.fillText('SafeBank ✦', x, y);
    }
  }

  ctx.globalCompositeOperation = 'destination-out';

  const getPosition = (event) => {
    const rect = canvas.getBoundingClientRect();
    if (event.touches) {
      return {
        x: event.touches[0].clientX - rect.left,
        y: event.touches[0].clientY - rect.top,
      };
    }

    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };

  const revealResult = async () => {
    canvas.style.opacity = '0';
    canvas.style.transition = 'opacity 0.4s';

    try {
      const response = await fetch(`/scratch-card/${cardId}/scratch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await response.json();

      const resultArea = document.getElementById('resultArea');
      const winResult = document.getElementById('winResult');
      const loseResult = document.getElementById('loseResult');
      const winAmount = document.getElementById('winAmount');
      const claimBtn = document.getElementById('claimBtn');

      if (!resultArea || !winResult || !loseResult || !winAmount || !claimBtn) return;

      resultArea.hidden = false;

      if (data.rewardType === 'cashback') {
        winAmount.textContent = formatInr(data.rewardAmount);
        claimBtn.textContent = `Add ${formatInr(data.rewardAmount)} to wallet`;
        winResult.hidden = false;
      } else {
        loseResult.hidden = false;
      }
    } catch (error) {
      console.error('Scratch error:', error);
    }
  };

  const checkProgress = () => {
    if (revealed) return;

    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let cleared = 0;

    for (let index = 3; index < data.length; index += 4) {
      if (data[index] === 0) {
        cleared += 1;
      }
    }

    if (cleared / totalPixels > 0.55) {
      revealed = true;
      revealResult();
    }
  };

  const draw = (event) => {
    if (!isDrawing) return;

    event.preventDefault();
    const position = getPosition(event);
    ctx.beginPath();
    ctx.arc(position.x, position.y, 24, 0, Math.PI * 2);
    ctx.fill();
    checkProgress();
  };

  canvas.addEventListener('mousedown', (event) => {
    isDrawing = true;
    draw(event);
  });
  canvas.addEventListener('mousemove', draw);
  canvas.addEventListener('mouseup', () => {
    isDrawing = false;
  });
  canvas.addEventListener('mouseleave', () => {
    isDrawing = false;
  });
  canvas.addEventListener('touchstart', (event) => {
    isDrawing = true;
    draw(event);
  }, { passive: false });
  canvas.addEventListener('touchmove', draw, { passive: false });
  canvas.addEventListener('touchend', () => {
    isDrawing = false;
  });
}
