document.addEventListener('DOMContentLoaded', () => {
  const phoneInputs = document.querySelectorAll('[data-phone-field]');
  phoneInputs.forEach((input) => {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^\d+\-\s()]/g, '');
    });
  });

  const faceFlows = document.querySelectorAll('[data-face-flow]');

  faceFlows.forEach((form) => {
    const video = form.querySelector('[data-face-video]');
    const canvas = form.querySelector('[data-face-canvas]');
    const preview = form.querySelector('[data-face-preview]');
    const hiddenInput = form.querySelector('[data-face-input]');
    const status = form.querySelector('[data-camera-status]');
    const startButton = form.querySelector('[data-start-camera]');
    const captureButton = form.querySelector('[data-capture-face]');
    const cameraSelect = form.querySelector('[data-camera-select]');

    let stream;
    let selectedDeviceId = '';

    function setStatus(message) {
      if (status) {
        status.textContent = message;
      }
    }

    function stopStream() {
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    }

    function scoreCamera(device) {
      const label = String(device.label || '').toLowerCase();

      if (!label) {
        return 10;
      }

      const blockedTerms = [
        'phone',
        'mobile',
        'droidcam',
        'iriun',
        'epoccam',
        'continuity',
        'virtual',
        'obs',
        'snap',
        'android',
        'iphone',
        'ip camera',
      ];
      const preferredTerms = ['integrated', 'webcam', 'hd', 'front', 'built-in'];

      let score = 20;

      blockedTerms.forEach((term) => {
        if (label.includes(term)) {
          score -= 30;
        }
      });

      preferredTerms.forEach((term) => {
        if (label.includes(term)) {
          score += 15;
        }
      });

      if (label.includes('camera')) {
        score += 5;
      }

      return score;
    }

    function preferredDeviceId(devices) {
      if (selectedDeviceId && devices.some((device) => device.deviceId === selectedDeviceId)) {
        return selectedDeviceId;
      }

      const sorted = [...devices].sort((left, right) => scoreCamera(right) - scoreCamera(left));
      return sorted[0]?.deviceId || '';
    }

    function renderCameraOptions(devices) {
      if (!cameraSelect) {
        return;
      }

      cameraSelect.innerHTML = '';

      devices.forEach((device, index) => {
        const option = document.createElement('option');
        option.value = device.deviceId;
        option.textContent = device.label || `Camera ${index + 1}`;
        cameraSelect.appendChild(option);
      });

      cameraSelect.disabled = devices.length === 0;
    }

    async function loadCameraDevices() {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((device) => device.kind === 'videoinput');
      renderCameraOptions(cameras);

      if (!cameras.length) {
        setStatus('No camera was found on this device. Use OTP login instead.');
        return [];
      }

      selectedDeviceId = preferredDeviceId(cameras);

      if (cameraSelect && selectedDeviceId) {
        cameraSelect.value = selectedDeviceId;
      }

      return cameras;
    }

    async function requestCameraAccess() {
      const permissionStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      permissionStream.getTracks().forEach((track) => track.stop());
    }

    async function startCameraWithDevice(deviceId) {
      stopStream();

      const constraintsToTry = [];

      if (deviceId) {
        constraintsToTry.push({
          video: {
            deviceId: { exact: deviceId },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      }

      constraintsToTry.push(
        {
          video: {
            facingMode: { ideal: 'user' },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        },
        {
          video: true,
          audio: false,
        }
      );

      try {
        let lastError;

        for (const constraints of constraintsToTry) {
          try {
            stream = await navigator.mediaDevices.getUserMedia(constraints);
            break;
          } catch (error) {
            lastError = error;
          }
        }

        if (!stream) {
          throw lastError || new Error('Camera is unavailable.');
        }

        video.srcObject = stream;
        video.muted = true;
        video.autoplay = true;
        video.playsInline = true;
        await video.play();

        const activeTrack = stream.getVideoTracks()[0];
        const activeLabel = activeTrack?.label || 'Selected camera';
        setStatus(`${activeLabel} is live. Hold still and capture once.`);
      } catch (error) {
        if (error?.name === 'NotAllowedError') {
          setStatus('Camera permission was denied. Allow camera access in the browser and try again.');
          return;
        }

        if (error?.name === 'NotFoundError') {
          setStatus('No camera was found on this device. Use OTP login instead.');
          return;
        }

        setStatus('Camera could not start. Open on localhost or HTTPS and make sure another app is not using the camera.');
      }
    }

    async function startCamera() {
      if (!window.isSecureContext) {
        setStatus('Camera needs a secure page. Open SafeBank on http://localhost:3000 or HTTPS.');
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('Camera access is not supported in this browser. Use OTP login instead.');
        return;
      }

      try {
        await requestCameraAccess();
        const cameras = await loadCameraDevices();
        if (!cameras.length) {
          return;
        }

        await startCameraWithDevice(selectedDeviceId);
      } catch (error) {
        if (error?.name === 'NotAllowedError') {
          setStatus('Camera permission was denied. Allow camera access in the browser and try again.');
          return;
        }

        setStatus('Camera setup failed. Close other camera apps and try again.');
      }
    }

    function captureFace() {
      if (!video.videoWidth || !video.videoHeight) {
        setStatus('Start the camera before capturing.');
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const imageData = canvas.toDataURL('image/jpeg', 0.9);
      hiddenInput.value = imageData;
      preview.src = imageData;
      preview.hidden = false;
      setStatus('Face captured. You can submit now.');
    }

    startButton?.addEventListener('click', startCamera);
    captureButton?.addEventListener('click', captureFace);
    cameraSelect?.addEventListener('change', async () => {
      selectedDeviceId = cameraSelect.value;
      if (!selectedDeviceId) {
        setStatus('Choose a camera first.');
        return;
      }

      await startCameraWithDevice(selectedDeviceId);
    });

    form.addEventListener('submit', (event) => {
      if (!hiddenInput.value) {
        event.preventDefault();
        setStatus('Capture a face image before submitting.');
      }
    });

    window.addEventListener('beforeunload', () => {
      stopStream();
    });

    window.addEventListener('pagehide', () => {
      stopStream();
    });
  });
});
