// ===== EVE-Inspired Desktop Pet Face =====
// Smooth, expressive LED-like eyes with many emotions

const canvas = document.getElementById('pet-face');
const ctx = canvas.getContext('2d');

// ===== State & Animation System =====
let currentState = 'idle';
let currentEmotion = 'neutral';

// Animation parameters (smoothly interpolated)
let anim = {
  eyeOpenness: 1,        // 0 = closed, 1 = open, >1 = wide
  eyeSquint: 0,          // 0 = normal, positive = happy squint, negative = wider
  pupilX: 0,             // -1 to 1, horizontal look
  pupilY: 0,             // -1 to 1, vertical look
  eyeTilt: 0,            // Eye rotation (radians)
  glowIntensity: 0.6,    // Eye glow amount
  glowColor: [0, 180, 255], // RGB glow color
  eyeSpacing: 75,        // Distance between eyes
  pupilSize: 1,          // Pupil scale
  sweatDrop: 0,          // 0-1 for sweat animation
  heartPhase: 0,         // For love eyes animation
  spiralPhase: 0,        // For confused eyes
  zzz: 0,                // Sleep indicator
  blush: 0,              // Blush intensity
};

// Target values for smooth interpolation
let target = { ...anim };

// Timers
let blinkTimer = 0;
let breathePhase = 0;
let idleLookTimer = 0;
let animationTime = 0;

// Audio monitoring
let audioContext = null;
let analyser = null;
let micLevel = 0;
let micThreshold = 0.02; // Default threshold
let isSpeaking = false;
let speakingTimeout = null;

// Wake word detection
let wakeWordStream = null;
let wakeWordRecorder = null;
let wakeWordActive = false;
let wakeWordProcessing = false;
let silenceFrames = 0;
const WAKE_CHUNK_MS = 2000;
const SILENCE_THRESHOLD_FRAMES = 10;

// Config loaded from server
let petConfig = {
  petName: 'Pixel',
  wakeWord: 'hey pixel',
  voice: 'hannah'
};

// ===== Emotion Definitions =====
const emotions = {
  neutral: {
    eyeOpenness: 1, eyeSquint: 0, eyeTilt: 0, glowIntensity: 0.5,
    glowColor: [0, 180, 255], pupilSize: 1
  },
  happy: {
    eyeOpenness: 0.9, eyeSquint: 0.35, eyeTilt: -0.03, glowIntensity: 0.8,
    glowColor: [0, 200, 255], pupilSize: 1
  },
  excited: {
    eyeOpenness: 1.2, eyeSquint: 0.2, eyeTilt: 0, glowIntensity: 1,
    glowColor: [50, 220, 255], pupilSize: 1.1
  },
  curious: {
    eyeOpenness: 1.15, eyeSquint: -0.1, eyeTilt: 0.1, glowIntensity: 0.7,
    glowColor: [0, 180, 255], pupilSize: 1.05
  },
  thinking: {
    eyeOpenness: 0.95, eyeSquint: 0.15, eyeTilt: 0.08, glowIntensity: 0.6,
    glowColor: [100, 180, 230], pupilSize: 0.9
  },
  sad: {
    eyeOpenness: 0.85, eyeSquint: 0.2, eyeTilt: 0.18, glowIntensity: 0.4,
    glowColor: [80, 150, 200], pupilSize: 0.95
  },
  concerned: {
    eyeOpenness: 1, eyeSquint: 0.1, eyeTilt: 0.12, glowIntensity: 0.55,
    glowColor: [100, 170, 220], pupilSize: 1
  },
  love: {
    eyeOpenness: 0.95, eyeSquint: 0.25, eyeTilt: -0.02, glowIntensity: 0.9,
    glowColor: [255, 100, 150], pupilSize: 1.1
  },
  laughing: {
    eyeOpenness: 0.3, eyeSquint: 0.6, eyeTilt: -0.05, glowIntensity: 0.9,
    glowColor: [50, 220, 255], pupilSize: 1
  },
  giggling: {
    eyeOpenness: 0.5, eyeSquint: 0.5, eyeTilt: -0.03, glowIntensity: 0.85,
    glowColor: [30, 210, 255], pupilSize: 1
  },
  confused: {
    eyeOpenness: 1.1, eyeSquint: 0, eyeTilt: 0.15, glowIntensity: 0.6,
    glowColor: [150, 180, 220], pupilSize: 1
  },
  surprised: {
    eyeOpenness: 1.4, eyeSquint: -0.2, eyeTilt: 0, glowIntensity: 0.95,
    glowColor: [100, 220, 255], pupilSize: 1.2
  },
  sweating: {
    eyeOpenness: 0.9, eyeSquint: 0.15, eyeTilt: 0.05, glowIntensity: 0.5,
    glowColor: [100, 180, 220], pupilSize: 0.95
  },
  sleeping: {
    eyeOpenness: 0, eyeSquint: 0.3, eyeTilt: 0, glowIntensity: 0.2,
    glowColor: [80, 140, 180], pupilSize: 1
  },
  angry: {
    eyeOpenness: 0.85, eyeSquint: 0.3, eyeTilt: -0.15, glowIntensity: 0.8,
    glowColor: [255, 120, 80], pupilSize: 0.9
  },
  shy: {
    eyeOpenness: 0.8, eyeSquint: 0.25, eyeTilt: 0.05, glowIntensity: 0.6,
    glowColor: [255, 150, 180], pupilSize: 0.9
  }
};

// ===== State Definitions =====
const states = {
  idle: { baseEmotion: 'neutral', canBlink: true, idleMovement: true },
  listening: { baseEmotion: 'curious', canBlink: true, idleMovement: false },
  thinking: { baseEmotion: 'thinking', canBlink: true, idleMovement: false },
  speaking: { baseEmotion: 'happy', canBlink: true, idleMovement: false },
  asleep: { baseEmotion: 'sleeping', canBlink: false, idleMovement: false },
  blinking: { baseEmotion: 'neutral', canBlink: false, idleMovement: false },
};

// ===== Core Animation Functions =====
function lerp(current, target, speed) {
  return current + (target - current) * speed;
}

function lerpColor(current, target, speed) {
  return current.map((c, i) => lerp(c, target[i], speed));
}

function setEmotion(emotionName) {
  const emotion = emotions[emotionName] || emotions.neutral;
  currentEmotion = emotionName;
  
  Object.assign(target, emotion);
  
  // Special animations for certain emotions
  if (emotionName === 'love') {
    target.heartPhase = 1;
  } else {
    target.heartPhase = 0;
  }
  
  if (emotionName === 'confused') {
    target.spiralPhase = 1;
  } else {
    target.spiralPhase = 0;
  }
  
  if (emotionName === 'sweating') {
    target.sweatDrop = 1;
  } else {
    target.sweatDrop = 0;
  }
  
  if (emotionName === 'sleeping') {
    target.zzz = 1;
  } else {
    target.zzz = 0;
  }
  
  if (emotionName === 'shy' || emotionName === 'love') {
    target.blush = 1;
  } else {
    target.blush = 0;
  }
}

function setState(stateName, emotionOverride = null) {
  const state = states[stateName] || states.idle;
  currentState = stateName;
  
  // Apply state-specific modifications
  if (stateName === 'listening') {
    target.pupilY = -0.15;
    target.glowIntensity = 0.85;
  } else if (stateName === 'thinking') {
    // Thinking animation handled in animate()
  } else if (stateName === 'speaking') {
    // Speaking animation handled in animate()
  }
  
  // Set emotion (override or state default)
  setEmotion(emotionOverride || state.baseEmotion);
}

function updateFace(newState, newEmotion) {
  setState(newState, newEmotion);
}

// ===== Drawing Functions =====
function drawEye(centerX, centerY, isLeft) {
  const baseWidth = 55;
  const baseHeight = 70;
  
  const height = baseHeight * Math.max(0.05, anim.eyeOpenness);
  const width = baseWidth * (1 - anim.eyeSquint * 0.25);
  const tilt = isLeft ? anim.eyeTilt : -anim.eyeTilt;
  
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(tilt);
  
  // Outer glow
  const [r, g, b] = anim.glowColor;
  const glowGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, width * 1.6);
  glowGradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${anim.glowIntensity * 0.35})`);
  glowGradient.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${anim.glowIntensity * 0.12})`);
  glowGradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  
  ctx.fillStyle = glowGradient;
  ctx.beginPath();
  ctx.ellipse(0, 0, width * 1.6, height * 1.4, 0, 0, Math.PI * 2);
  ctx.fill();
  
  // Main eye shape
  if (anim.eyeOpenness > 0.08) {
    const eyeGradient = ctx.createLinearGradient(0, -height, 0, height);
    eyeGradient.addColorStop(0, `rgba(${Math.min(255, r + 80)}, ${Math.min(255, g + 50)}, ${Math.min(255, b + 30)}, 0.95)`);
    eyeGradient.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.9)`);
    eyeGradient.addColorStop(1, `rgba(${Math.max(0, r - 50)}, ${Math.max(0, g - 30)}, ${Math.max(0, b - 30)}, 0.85)`);
    
    ctx.fillStyle = eyeGradient;
    ctx.beginPath();
    ctx.ellipse(0, 0, width, height, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // Inner highlight
    ctx.fillStyle = `rgba(255, 255, 255, ${0.25 + anim.glowIntensity * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(-width * 0.25, -height * 0.35, width * 0.28, height * 0.22, -0.3, 0, Math.PI * 2);
    ctx.fill();
    
    // Pupil/dark center
    if (anim.eyeOpenness > 0.25) {
      const pupilOffsetX = anim.pupilX * width * 0.35;
      const pupilOffsetY = anim.pupilY * height * 0.3;
      const pSize = width * 0.45 * anim.pupilSize;
      
      const pupilGradient = ctx.createRadialGradient(
        pupilOffsetX, pupilOffsetY, 0,
        pupilOffsetX, pupilOffsetY, pSize
      );
      pupilGradient.addColorStop(0, 'rgba(0, 40, 80, 0.5)');
      pupilGradient.addColorStop(0.6, 'rgba(0, 60, 120, 0.25)');
      pupilGradient.addColorStop(1, 'rgba(0, 80, 150, 0)');
      
      ctx.fillStyle = pupilGradient;
      ctx.beginPath();
      ctx.ellipse(pupilOffsetX, pupilOffsetY, pSize, height * 0.4 * anim.pupilSize, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    
    // Love eyes - draw hearts
    if (anim.heartPhase > 0.1 && anim.eyeOpenness > 0.3) {
      drawHeart(0, 0, width * 0.5 * anim.heartPhase);
    }
    
    // Confused eyes - draw spirals
    if (anim.spiralPhase > 0.1 && anim.eyeOpenness > 0.3) {
      drawSpiral(0, 0, width * 0.4, anim.spiralPhase);
    }
  } else {
    // Closed eye line
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.9)`;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-width * 0.8, 0);
    ctx.lineTo(width * 0.8, 0);
    ctx.stroke();
  }
  
  ctx.restore();
}

function drawHeart(x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(255, 80, 120, 0.7)';
  ctx.beginPath();
  const s = size;
  ctx.moveTo(0, s * 0.3);
  ctx.bezierCurveTo(-s * 0.5, -s * 0.3, -s, s * 0.1, 0, s * 0.8);
  ctx.bezierCurveTo(s, s * 0.1, s * 0.5, -s * 0.3, 0, s * 0.3);
  ctx.fill();
  ctx.restore();
}

function drawSpiral(x, y, size, phase) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = `rgba(150, 180, 220, ${0.6 * phase})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 3 * Math.PI; i += 0.1) {
    const r = (i / (3 * Math.PI)) * size;
    const angle = i + animationTime * 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawSweatDrop(x, y, intensity) {
  if (intensity < 0.1) return;
  
  ctx.save();
  ctx.globalAlpha = intensity;
  
  // Animated drop position
  const dropY = y + Math.sin(animationTime * 3) * 5;
  
  ctx.fillStyle = 'rgba(150, 200, 255, 0.8)';
  ctx.beginPath();
  ctx.moveTo(x, dropY - 15);
  ctx.quadraticCurveTo(x + 8, dropY, x, dropY + 10);
  ctx.quadraticCurveTo(x - 8, dropY, x, dropY - 15);
  ctx.fill();
  
  // Highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(x - 2, dropY - 5, 2, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  
  ctx.restore();
}

function drawZzz(x, y, intensity) {
  if (intensity < 0.1) return;
  
  ctx.save();
  ctx.globalAlpha = intensity;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = 'rgba(150, 200, 255, 0.7)';
  
  const time = animationTime;
  for (let i = 0; i < 3; i++) {
    const offset = (time * 0.5 + i * 0.3) % 1;
    const zx = x + offset * 40;
    const zy = y - offset * 30 - i * 15;
    const scale = 0.7 + i * 0.15;
    const alpha = 1 - offset;
    
    ctx.globalAlpha = intensity * alpha;
    ctx.font = `bold ${14 + i * 4}px sans-serif`;
    ctx.fillText('z', zx, zy);
  }
  
  ctx.restore();
}

function drawBlush(x, y, intensity) {
  if (intensity < 0.1) return;
  
  ctx.save();
  ctx.globalAlpha = intensity * 0.4;
  
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, 25);
  gradient.addColorStop(0, 'rgba(255, 120, 150, 0.6)');
  gradient.addColorStop(1, 'rgba(255, 120, 150, 0)');
  
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(x, y, 25, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  
  ctx.restore();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  const [r, g, b] = anim.glowColor;
  
  // Background glow
  const bgGlow = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2, 0,
    canvas.width / 2, canvas.height / 2, 200
  );
  bgGlow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${anim.glowIntensity * 0.06})`);
  bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // Face container
  const faceGradient = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2 - 10, 0,
    canvas.width / 2, canvas.height / 2, 150
  );
  faceGradient.addColorStop(0, 'rgba(30, 35, 45, 0.92)');
  faceGradient.addColorStop(0.7, 'rgba(20, 25, 35, 0.95)');
  faceGradient.addColorStop(1, 'rgba(15, 18, 25, 0.3)');
  
  ctx.fillStyle = faceGradient;
  ctx.beginPath();
  ctx.ellipse(canvas.width / 2, canvas.height / 2, 160, 120, 0, 0, Math.PI * 2);
  ctx.fill();
  
  // Face outline
  ctx.strokeStyle = `rgba(${r * 0.5}, ${g * 0.6}, ${b * 0.7}, ${0.15 + anim.glowIntensity * 0.1})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(canvas.width / 2, canvas.height / 2, 160, 120, 0, 0, Math.PI * 2);
  ctx.stroke();
  
  // Breathing offset
  const breatheOffset = Math.sin(breathePhase) * 2;
  const eyeY = canvas.height / 2 - 5 + breatheOffset;
  const eyeSpacing = anim.eyeSpacing;
  
  // Draw blush
  drawBlush(canvas.width / 2 - 95, eyeY + 45, anim.blush);
  drawBlush(canvas.width / 2 + 95, eyeY + 45, anim.blush);
  
  // Draw eyes
  drawEye(canvas.width / 2 - eyeSpacing, eyeY, true);
  drawEye(canvas.width / 2 + eyeSpacing, eyeY, false);
  
  // Draw sweat drop
  drawSweatDrop(canvas.width / 2 + 120, eyeY - 30, anim.sweatDrop);
  
  // Draw zzz
  drawZzz(canvas.width / 2 + 100, eyeY - 50, anim.zzz);
  
  // Mic level indicator (subtle)
  if (currentState === 'listening' || wakeWordActive) {
    const levelWidth = 60;
    const levelHeight = 4;
    const levelX = canvas.width / 2 - levelWidth / 2;
    const levelY = canvas.height - 20;
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(levelX, levelY, levelWidth, levelHeight);
    
    const level = Math.min(1, micLevel / Math.max(0.01, micThreshold) * 0.5);
    ctx.fillStyle = level > 0.8 ? 'rgba(0, 255, 150, 0.6)' : 'rgba(0, 180, 255, 0.4)';
    ctx.fillRect(levelX, levelY, levelWidth * level, levelHeight);
  }
}

// ===== Animation Loop =====
function animate() {
  const speed = 0.1;
  const fastSpeed = 0.2;
  
  // Interpolate all animation values
  anim.eyeOpenness = lerp(anim.eyeOpenness, target.eyeOpenness, speed);
  anim.eyeSquint = lerp(anim.eyeSquint, target.eyeSquint, speed);
  anim.pupilX = lerp(anim.pupilX, target.pupilX, speed * 0.7);
  anim.pupilY = lerp(anim.pupilY, target.pupilY, speed * 0.7);
  anim.eyeTilt = lerp(anim.eyeTilt, target.eyeTilt, speed);
  anim.glowIntensity = lerp(anim.glowIntensity, target.glowIntensity, speed * 0.5);
  anim.glowColor = lerpColor(anim.glowColor, target.glowColor, speed * 0.3);
  anim.pupilSize = lerp(anim.pupilSize, target.pupilSize, speed);
  anim.sweatDrop = lerp(anim.sweatDrop, target.sweatDrop, speed * 0.5);
  anim.heartPhase = lerp(anim.heartPhase, target.heartPhase, speed);
  anim.spiralPhase = lerp(anim.spiralPhase, target.spiralPhase, speed);
  anim.zzz = lerp(anim.zzz, target.zzz, speed * 0.3);
  anim.blush = lerp(anim.blush, target.blush, speed * 0.5);
  
  // Update timers
  animationTime += 0.016;
  breathePhase += 0.025;
  blinkTimer += 16;
  
  // Auto-blink
  const state = states[currentState] || states.idle;
  if (state.canBlink && blinkTimer > 2500 + Math.random() * 2500) {
    const oldOpenness = target.eyeOpenness;
    target.eyeOpenness = 0;
    setTimeout(() => { target.eyeOpenness = oldOpenness; }, 120);
    blinkTimer = 0;
  }
  
  // Idle movement
  if (state.idleMovement) {
    idleLookTimer += 16;
    if (idleLookTimer > 2000 + Math.random() * 3000) {
      target.pupilX = (Math.random() - 0.5) * 0.4;
      target.pupilY = (Math.random() - 0.5) * 0.3;
      setTimeout(() => {
        target.pupilX = 0;
        target.pupilY = 0;
      }, 800 + Math.random() * 1200);
      idleLookTimer = 0;
    }
  }
  
  // Thinking animation
  if (currentState === 'thinking') {
    const t = animationTime;
    target.pupilX = Math.sin(t * 0.8) * 0.35;
    target.pupilY = Math.cos(t * 0.6) * 0.25 + 0.1;
  }
  
  // Speaking animation
  if (currentState === 'speaking') {
    target.glowIntensity = 0.7 + Math.sin(animationTime * 8) * 0.15;
    target.pupilX = Math.sin(animationTime * 2) * 0.1;
  }
  
  // Laughing/giggling animation
  if (currentEmotion === 'laughing' || currentEmotion === 'giggling') {
    target.eyeOpenness = 0.3 + Math.sin(animationTime * 12) * 0.15;
    anim.eyeSpacing = 75 + Math.sin(animationTime * 10) * 3;
  } else {
    anim.eyeSpacing = 75;
  }
  
  draw();
  requestAnimationFrame(animate);
}

animate();

// ===== WebSocket Connection =====
let ws = null;
function connectWebSocket() {
  ws = new WebSocket(`ws://${window.location.hostname}:8080/ws`);
  
  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      updateFace(data.state, data.emotion);
    } catch (e) {
      console.error('Invalid WS data', e);
    }
  };
  
  ws.onclose = () => {
    console.warn('WebSocket closed, reconnecting...');
    setTimeout(connectWebSocket, 2000);
  };
  
  ws.onerror = (err) => {
    console.error('WebSocket error:', err);
  };
}
connectWebSocket();

// ===== Load Config =====
async function loadConfig() {
  try {
    const resp = await fetch('/api/config');
    if (resp.ok) {
      petConfig = await resp.json();
      console.log('Config loaded:', petConfig);
      
      const petNameEl = document.getElementById('pet-name');
      if (petNameEl) {
        petNameEl.textContent = petConfig.petName.toUpperCase();
      }
      
      document.title = `${petConfig.petName} - Desktop Pet`;
      
      // Load saved threshold
      const savedThreshold = localStorage.getItem('micThreshold');
      if (savedThreshold) {
        micThreshold = parseFloat(savedThreshold);
        document.getElementById('threshold-slider').value = micThreshold * 1000;
        document.getElementById('threshold-value').textContent = Math.round(micThreshold * 1000);
      }
    }
  } catch (err) {
    console.error('Failed to load config:', err);
  }
}

// ===== Audio Level Monitoring =====
async function startAudioMonitoring(stream) {
  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    
    const source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);
    
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    
    function checkLevel() {
      if (!analyser) return;
      
      analyser.getByteFrequencyData(dataArray);
      const sum = dataArray.reduce((a, b) => a + b, 0);
      micLevel = sum / dataArray.length / 255;
      
      // Update level bar
      const levelBar = document.getElementById('mic-level-bar');
      if (levelBar) {
        levelBar.style.width = `${Math.min(100, micLevel * 500)}%`;
      }
      
      requestAnimationFrame(checkLevel);
    }
    
    checkLevel();
  } catch (err) {
    console.error('Audio monitoring error:', err);
  }
}

function stopAudioMonitoring() {
  if (audioContext) {
    audioContext.close();
    audioContext = null;
    analyser = null;
  }
}

// ===== Chat UI Elements =====
const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const micBtn = document.getElementById('mic-btn');
const ttsEnabled = document.getElementById('tts-enabled');
const wakeWordEnabled = document.getElementById('wake-word-enabled');
const wakeStatus = document.getElementById('wake-status');
const chatResponse = document.getElementById('chat-response');
const micSelect = document.getElementById('mic-select');
const thresholdSlider = document.getElementById('threshold-slider');
const thresholdValue = document.getElementById('threshold-value');

// Threshold slider
thresholdSlider?.addEventListener('input', (e) => {
  micThreshold = e.target.value / 1000;
  thresholdValue.textContent = e.target.value;
  localStorage.setItem('micThreshold', micThreshold);
});

// ===== Microphone Selection =====
async function loadMicDevices() {
  try {
    await navigator.mediaDevices.getUserMedia({ audio: true });
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter(d => d.kind === 'audioinput');
    
    micSelect.innerHTML = '';
    if (mics.length === 0) {
      micSelect.innerHTML = '<option value="">No microphones found</option>';
      return;
    }
    
    mics.forEach((mic, i) => {
      const option = document.createElement('option');
      option.value = mic.deviceId;
      option.textContent = mic.label || `Microphone ${i + 1}`;
      micSelect.appendChild(option);
    });
    
    const savedMic = localStorage.getItem('selectedMic');
    if (savedMic && mics.find(m => m.deviceId === savedMic)) {
      micSelect.value = savedMic;
    }
  } catch (err) {
    console.error('Failed to load mics:', err);
    micSelect.innerHTML = '<option value="">Mic access denied</option>';
  }
}

micSelect?.addEventListener('change', () => {
  localStorage.setItem('selectedMic', micSelect.value);
});

loadMicDevices();

// ===== Send Message =====
async function sendMessage() {
  const message = chatInput.value.trim();
  if (!message) return;
  
  chatInput.value = '';
  chatResponse.textContent = '...';
  sendBtn.disabled = true;
  micBtn.disabled = true;
  
  try {
    const resp = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message })
    });
    
    const data = await resp.json();
    
    if (data.error) {
      chatResponse.textContent = `Error: ${data.error}`;
      setState('idle', 'concerned');
    } else {
      // Parse emotion from response if present
      let reply = data.reply;
      let detectedEmotion = data.emotion || 'happy';
      
      // Check for emotion tags in response
      const emotionMatch = reply.match(/\[emotion:(\w+)\]/i);
      if (emotionMatch) {
        detectedEmotion = emotionMatch[1].toLowerCase();
        reply = reply.replace(/\[emotion:\w+\]/gi, '').trim();
      }
      
      chatResponse.textContent = reply;
      
      if (ttsEnabled.checked && reply) {
        setState('speaking', detectedEmotion);
        await speakText(reply);
      } else {
        setState('idle', detectedEmotion);
        setTimeout(() => setState('idle', 'neutral'), 3000);
      }
    }
  } catch (err) {
    chatResponse.textContent = 'Failed to connect';
    console.error(err);
    setState('idle', 'sad');
  }
  
  sendBtn.disabled = false;
  micBtn.disabled = false;
}

sendBtn?.addEventListener('click', sendMessage);
chatInput?.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') sendMessage();
});

// ===== Text-to-Speech =====
let currentAudio = null;

async function speakText(text) {
  try {
    // Stop any current audio
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    
    if (!response.ok) throw new Error('TTS failed');
    
    const audioBlob = await response.blob();
    const audioUrl = URL.createObjectURL(audioBlob);
    
    await new Promise(resolve => setTimeout(resolve, 200));
    
    currentAudio = new Audio(audioUrl);
    
    currentAudio.onended = () => {
      URL.revokeObjectURL(audioUrl);
      currentAudio = null;
      setState('idle', 'happy');
      setTimeout(() => setState('idle', 'neutral'), 2000);
    };
    
    currentAudio.onerror = () => {
      URL.revokeObjectURL(audioUrl);
      currentAudio = null;
      setState('idle', 'neutral');
    };
    
    await currentAudio.play();
    
  } catch (err) {
    console.error('TTS error:', err);
    setState('idle', 'neutral');
  }
}

// Stop speaking when user starts talking
function interruptSpeaking() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
    setState('listening', 'curious');
  }
}

// ===== Speech-to-Text =====
let mediaRecorder = null;
let audioChunks = [];
let recordingStream = null;

async function startRecording() {
  try {
    interruptSpeaking();
    
    const constraints = {
      audio: micSelect.value ? { deviceId: { exact: micSelect.value } } : true
    };
    
    recordingStream = await navigator.mediaDevices.getUserMedia(constraints);
    
    // Start audio monitoring
    startAudioMonitoring(recordingStream);
    
    mediaRecorder = new MediaRecorder(recordingStream, { mimeType: 'audio/webm' });
    audioChunks = [];
    
    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) audioChunks.push(e.data);
    };
    
    mediaRecorder.onstop = async () => {
      stopAudioMonitoring();
      const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      await transcribeAudio(audioBlob);
      
      if (recordingStream) {
        recordingStream.getTracks().forEach(t => t.stop());
        recordingStream = null;
      }
    };
    
    mediaRecorder.start();
    micBtn.classList.add('recording');
    setState('listening', 'curious');
    
  } catch (err) {
    console.error('Recording error:', err);
    chatResponse.textContent = 'Mic access denied';
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    micBtn.classList.remove('recording');
    setState('thinking', 'thinking');
  }
}

async function transcribeAudio(audioBlob) {
  chatResponse.textContent = 'Processing...';
  
  try {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'recording.webm');
    
    const resp = await fetch('/api/transcribe', {
      method: 'POST',
      body: formData
    });
    
    const data = await resp.json();
    
    if (data.text && data.text.trim()) {
      chatInput.value = data.text;
      await sendMessage();
    } else {
      chatResponse.textContent = data.error || 'Could not hear you';
      setState('idle', 'confused');
    }
  } catch (err) {
    chatResponse.textContent = 'Transcription failed';
    console.error(err);
    setState('idle', 'sad');
  }
}

// Mic button events
micBtn?.addEventListener('mousedown', startRecording);
micBtn?.addEventListener('mouseup', stopRecording);
micBtn?.addEventListener('mouseleave', () => {
  if (mediaRecorder?.state === 'recording') stopRecording();
});
micBtn?.addEventListener('touchstart', (e) => { e.preventDefault(); startRecording(); });
micBtn?.addEventListener('touchend', stopRecording);

// ===== Memory Clear =====
document.getElementById('clear-btn')?.addEventListener('click', async () => {
  try {
    await fetch('/api/memory', { method: 'DELETE' });
    chatResponse.textContent = 'Memory cleared!';
    setState('idle', 'happy');
  } catch (err) {
    chatResponse.textContent = 'Failed to clear';
  }
});

// ===== Wake Word Detection =====
function getWakePhrases() {
  const name = petConfig.petName.toLowerCase();
  return [
    `hey ${name}`, `hey ${name}s`, `hi ${name}`, `hay ${name}`,
    `okay ${name}`, `ok ${name}`, name
  ];
}

async function startWakeWordListener() {
  if (wakeWordActive) return;
  
  try {
    const constraints = {
      audio: micSelect.value ? { deviceId: { exact: micSelect.value } } : true
    };
    wakeWordStream = await navigator.mediaDevices.getUserMedia(constraints);
    
    // Start monitoring for level display
    startAudioMonitoring(wakeWordStream);
    
    wakeWordActive = true;
    wakeStatus.textContent = `👂 Listening for "Hey ${petConfig.petName}"`;
    wakeStatus.className = 'listening';
    
    recordWakeWordChunk();
  } catch (err) {
    console.error('Wake word error:', err);
    wakeStatus.textContent = '⚠️ Mic access needed';
    wakeWordEnabled.checked = false;
  }
}

function stopWakeWordListener() {
  wakeWordActive = false;
  wakeWordProcessing = false;
  
  stopAudioMonitoring();
  
  if (wakeWordRecorder?.state === 'recording') {
    wakeWordRecorder.stop();
  }
  
  if (wakeWordStream) {
    wakeWordStream.getTracks().forEach(t => t.stop());
    wakeWordStream = null;
  }
  
  wakeStatus.textContent = '';
  wakeStatus.className = '';
}

function recordWakeWordChunk() {
  if (!wakeWordActive || !wakeWordStream || wakeWordProcessing) return;
  
  // Check if mic level is above threshold before recording
  if (micLevel < micThreshold) {
    silenceFrames++;
    if (silenceFrames < SILENCE_THRESHOLD_FRAMES) {
      setTimeout(recordWakeWordChunk, 200);
      return;
    }
  }
  silenceFrames = 0;
  
  const chunks = [];
  wakeWordRecorder = new MediaRecorder(wakeWordStream, { mimeType: 'audio/webm' });
  
  wakeWordRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  
  wakeWordRecorder.onstop = async () => {
    if (!wakeWordActive || chunks.length === 0) return;
    
    wakeWordProcessing = true;
    wakeStatus.textContent = '🔍 Checking...';
    wakeStatus.className = 'processing';
    
    const audioBlob = new Blob(chunks, { type: 'audio/webm' });
    
    try {
      const formData = new FormData();
      formData.append('audio', audioBlob, 'wake.webm');
      
      const resp = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData
      });
      
      const data = await resp.json();
      
      if (data.text) {
        const text = data.text.toLowerCase().trim();
        console.log('Wake check:', text, 'Level:', micLevel);
        
        const wakePhrases = getWakePhrases();
        const detected = wakePhrases.some(phrase => text.includes(phrase));
        
        if (detected) {
          wakeStatus.textContent = '✨ Heard you!';
          setState('listening', 'excited');
          
          let command = text;
          for (const phrase of wakePhrases) {
            command = command.replace(phrase, '').trim();
          }
          
          // Clean up punctuation
          command = command.replace(/[.,!?]/g, '').trim();
          
          await activateFromWakeWord(command);
          return;
        }
      }
    } catch (e) {
      console.error('Wake word error:', e);
    }
    
    wakeWordProcessing = false;
    if (wakeWordActive) {
      wakeStatus.textContent = `👂 Listening for "Hey ${petConfig.petName}"`;
      wakeStatus.className = 'listening';
      setTimeout(recordWakeWordChunk, 100);
    }
  };
  
  wakeWordRecorder.start();
  setTimeout(() => {
    if (wakeWordRecorder?.state === 'recording') {
      wakeWordRecorder.stop();
    }
  }, WAKE_CHUNK_MS);
}

async function activateFromWakeWord(command) {
  stopWakeWordListener();
  interruptSpeaking();
  
  if (command && command.length > 3) {
    // Direct command
    chatInput.value = command;
    await sendMessage();
  } else {
    // Wait for command
    wakeStatus.textContent = '🎤 Listening...';
    await startRecording();
    
    // Auto-stop after 5 seconds
    setTimeout(() => {
      if (mediaRecorder?.state === 'recording') {
        stopRecording();
      }
    }, 5000);
  }
  
  resumeWakeWord();
}

function resumeWakeWord() {
  if (wakeWordEnabled.checked && !wakeWordActive) {
    setTimeout(() => {
      wakeWordProcessing = false;
      startWakeWordListener();
    }, 1500);
  }
}

wakeWordEnabled?.addEventListener('change', () => {
  if (wakeWordEnabled.checked) {
    startWakeWordListener();
  } else {
    stopWakeWordListener();
  }
});

// Patch sendMessage to resume wake word
const _origSend = sendMessage;
sendMessage = async function() {
  await _origSend();
  resumeWakeWord();
};

// ===== Initialize =====
loadConfig();
