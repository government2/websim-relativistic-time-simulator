import * as THREE from 'three';

// State Management
const state = {
    velocity: 0, // as fraction of c
    gamma: 1,
    earthTime: 0,
    shipTime: 0,
    lastFrame: performance.now(),
    paused: false
};

// Initialize Three.js
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
document.getElementById('canvas-container').appendChild(renderer.domElement);

// Lighting
const ambientLight = new THREE.AmbientLight(0x404040, 2);
scene.add(ambientLight);
const pointLight = new THREE.PointLight(0xffffff, 20);
pointLight.position.set(5, 5, 5);
scene.add(pointLight);

// Spacecraft
const shipGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();
const shipTexture = textureLoader.load('spacecraft_top.png');

const shipGeometry = new THREE.PlaneGeometry(2, 2);
const shipMaterial = new THREE.MeshBasicMaterial({ 
    map: shipTexture, 
    transparent: true,
    side: THREE.DoubleSide
});
const shipMesh = new THREE.Mesh(shipGeometry, shipMaterial);
shipMesh.rotation.x = -Math.PI / 2; // Lay flat
shipGroup.add(shipMesh);
scene.add(shipGroup);

// Engine Glow
const engineGeometry = new THREE.CircleGeometry(0.2, 16);
const engineMaterial = new THREE.MeshBasicMaterial({ color: 0x00f2ff, transparent: true, opacity: 0.8 });
const engineGlow = new THREE.Mesh(engineGeometry, engineMaterial);
engineGlow.rotation.x = -Math.PI / 2;
engineGlow.position.set(0, -0.1, 0.9);
shipGroup.add(engineGlow);

// Starfield
const starCount = 5000;
const starGeometry = new THREE.BufferGeometry();
const starPositions = new Float32Array(starCount * 3);
const starSpeeds = new Float32Array(starCount);

for (let i = 0; i < starCount; i++) {
    starPositions[i * 3] = (Math.random() - 0.5) * 100;
    starPositions[i * 3 + 1] = (Math.random() - 0.5) * 100;
    starPositions[i * 3 + 2] = (Math.random() - 0.5) * 200;
    starSpeeds[i] = Math.random() * 0.5 + 0.1;
}

starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const starMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.1, transparent: true });
const starPoints = new THREE.Points(starGeometry, starMaterial);
scene.add(starPoints);

camera.position.set(0, 4, 6);
camera.lookAt(0, 0, 0);

// Audio
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
let engineOscillator = null;
let engineGain = null;

function setupAudio() {
    engineGain = audioCtx.createGain();
    engineGain.gain.value = 0.05;
    engineGain.connect(audioCtx.destination);
    
    // Using an oscillator as a fallback or base for the engine hum
    engineOscillator = audioCtx.createOscillator();
    engineOscillator.type = 'sawtooth';
    engineOscillator.frequency.setValueAtTime(50, audioCtx.currentTime);
    
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(200, audioCtx.currentTime);
    
    engineOscillator.connect(filter);
    filter.connect(engineGain);
    engineOscillator.start();
}

function updateAudioPitch() {
    if (!engineOscillator) return;
    const absV = Math.abs(state.velocity);
    engineOscillator.frequency.setTargetAtTime(50 + absV * 100, audioCtx.currentTime, 0.1);
    engineGain.gain.setTargetAtTime(0.02 + absV * 0.08, audioCtx.currentTime, 0.1);
}

// Logic & Calculations
function calculateGamma(v) {
    if (Math.abs(v) >= 1) return Infinity;
    return 1 / Math.sqrt(1 - v * v);
}

function formatTime(seconds) {
    const isNegative = seconds < 0;
    const absSec = Math.abs(seconds);
    const hrs = Math.floor(absSec / 3600);
    const mins = Math.floor((absSec % 3600) / 60);
    const secs = (absSec % 60).toFixed(2);
    return `${isNegative ? '-' : ''}${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.padStart(5, '0')}`;
}

// UI Handlers
const slider = document.getElementById('velocity-slider');
const input = document.getElementById('velocity-input');
const velocityDisplay = document.getElementById('velocity-display');
const gammaDisplay = document.getElementById('gamma-val');
const earthClockDisplay = document.getElementById('earth-clock');
const shipClockDisplay = document.getElementById('ship-clock');
const statusText = document.getElementById('status-text');
const resetBtn = document.getElementById('reset-btn');

function updateVelocity(val) {
    state.velocity = parseFloat(val);
    slider.value = state.velocity;
    input.value = state.velocity;
    velocityDisplay.innerText = state.velocity.toFixed(3);
    
    if (Math.abs(state.velocity) >= 1) {
        state.gamma = Infinity;
        gammaDisplay.innerText = "∞";
        statusText.innerText = "Singularity / Warp";
    } else {
        state.gamma = calculateGamma(state.velocity);
        gammaDisplay.innerText = state.gamma.toFixed(4);
        
        if (state.velocity === 0) {
            statusText.innerText = "Stationary";
            statusText.className = "";
        } else if (state.velocity > 0) {
            statusText.innerText = "Forward Motion";
            statusText.className = "status-forward";
        } else {
            statusText.innerText = "Retrograde (Time Reversal)";
            statusText.className = "status-backward";
        }
    }
    updateAudioPitch();
}

slider.addEventListener('input', (e) => updateVelocity(e.target.value));
input.addEventListener('change', (e) => updateVelocity(e.target.value));
resetBtn.addEventListener('click', () => {
    state.earthTime = 0;
    state.shipTime = 0;
});

// Animation Loop
function animate() {
    requestAnimationFrame(animate);
    
    const now = performance.now();
    const dt = (now - state.lastFrame) / 1000;
    state.lastFrame = now;

    // Update time
    // dt is local "Earth" time step
    state.earthTime += dt;
    
    // Relativistic Ship Time Logic
    // Proper time dt' = dt / gamma
    // If v < 0, user wants "backwards time travel" simulation
    if (Math.abs(state.velocity) < 1) {
        const timeStep = dt / state.gamma;
        if (state.velocity < 0) {
            // Simulated backwards time
            state.shipTime -= timeStep; 
        } else {
            state.shipTime += timeStep;
        }
    } else {
        // Tachyonic / C limit logic: effectively frozen or erratic
        // Just keep current ship time for simplicity or jitter it
    }

    // UI Updates
    earthClockDisplay.innerText = formatTime(state.earthTime);
    shipClockDisplay.innerText = formatTime(state.shipTime);

    // Visuals
    const v = state.velocity;
    const starPos = starPoints.geometry.attributes.position.array;
    
    for (let i = 0; i < starCount; i++) {
        // Move stars based on velocity
        // v is fraction of c, we scale for visual effect
        const speed = starSpeeds[i] * (1 + Math.abs(v) * 20);
        
        // Direction depends on velocity sign
        if (v >= 0) {
            starPos[i * 3 + 2] += speed;
            if (starPos[i * 3 + 2] > 100) starPos[i * 3 + 2] = -100;
        } else {
            starPos[i * 3 + 2] -= speed;
            if (starPos[i * 3 + 2] < -100) starPos[i * 3 + 2] = 100;
        }
    }
    starPoints.geometry.attributes.position.needsUpdate = true;

    // Ship motion effects
    shipGroup.position.y = Math.sin(now * 0.002) * 0.1;
    shipGroup.rotation.z = Math.sin(now * 0.001) * 0.05;
    
    // Engine visual
    const engineScale = 0.5 + Math.abs(v) * 1.5;
    engineGlow.scale.set(engineScale, engineScale, engineScale);
    engineGlow.material.opacity = 0.3 + Math.abs(v) * 0.7;
    engineGlow.material.color.setHex(v < 0 ? 0xff3c3c : 0x00f2ff);

    // Color shifting (Doppler simulation simple)
    if (Math.abs(v) > 0.8) {
        const hue = v > 0 ? 0.6 : 0.0; // Blue shift vs Red shift
        starMaterial.color.setHSL(hue, 0.8, 0.8);
    } else {
        starMaterial.color.setHex(0xffffff);
    }

    renderer.render(scene, camera);
}

// Initialize
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Start audio on first interaction
window.addEventListener('mousedown', () => {
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
        setupAudio();
    }
}, { once: true });

updateVelocity(0);
animate();