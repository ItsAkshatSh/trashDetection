// DOM Elements
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const startBtn = document.getElementById('startBtn');
const captureBtn = document.getElementById('captureBtn');
const stopBtn = document.getElementById('stopBtn');
const status = document.getElementById('status');
const results = document.getElementById('results');
const overlay = document.getElementById('overlay');
const latestUrlElement = document.getElementById('latestUrl');
const allUrlElement = document.getElementById('allUrl');

// API Configuration
const API_URL = 'https://serverless.roboflow.com/waste-classification-uwqfy/1';
const API_KEY = 'PmcpMAPeSEuwBq1dRLeq';

// State
let stream = null;
let detectionData = {
    latest: null,
    all: []
};

// Estimate distance based on object size
function estimateDistance(width, height) {
    const avgSize = (width + height) / 2;
    const focalLength = 500;
    const realWorldSize = 15;
    return (realWorldSize * focalLength) / avgSize;
}

// Generate data URLs for mclab.ai
function generateDataUrls() {
    if (detectionData.latest) {
        const latestJson = JSON.stringify(detectionData.latest);
        const latestDataUrl = 'data:application/json;base64,' + btoa(latestJson);
        latestUrlElement.textContent = latestDataUrl;
    }

    const allJson = JSON.stringify({
        detections: detectionData.all,
        count: detectionData.all.length,
        timestamp: Date.now()
    });
    const allDataUrl = 'data:application/json;base64,' + btoa(allJson);
    allUrlElement.textContent = allDataUrl;
}

// Update status message
function setStatus(message) {
    status.textContent = message;
}

// Start camera and continuous detection
async function startCamera() {
    try {
        // First check if we have permission
        const permission = await navigator.permissions.query({ name: 'camera' });
        if (permission.state === 'denied') {
            setStatus('Camera access denied. Please allow camera access and try again.');
            return;
        }

        stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'environment',
                width: { ideal: 1280 },
                height: { ideal: 720 }
            }
        });
        
        video.srcObject = stream;

        video.onloadedmetadata = () => {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            overlay.style.width = video.offsetWidth + 'px';
            overlay.style.height = video.offsetHeight + 'px';
            
            // Start continuous detection once camera is ready
            startContinuousDetection();
        };

        startBtn.disabled = true;
        captureBtn.style.display = 'none'; // Hide the detect button since detection is automatic
        stopBtn.disabled = false;
        setStatus('Camera active - Detection running');
    } catch (error) {
        setStatus('Camera access denied');
        console.error('Camera error:', error);
    }
}

// Stop camera
function stopCamera() {
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        video.srcObject = null;
    }
    
    startBtn.disabled = false;
    captureBtn.disabled = true;
    stopBtn.disabled = true;
    overlay.innerHTML = '';
    setStatus('Camera stopped');
}

// Capture and detect trash
async function captureAndDetect() {
    captureBtn.disabled = true;
    setStatus('Detecting...');

    // Capture frame from video
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];

    try {
        const response = await fetch(`${API_URL}?api_key=${API_KEY}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: imageData
        });

        const data = await response.json();

        if (data.predictions && data.predictions.length > 0) {
            const detections = data.predictions.map(pred => ({
                class: pred.class,
                confidence: pred.confidence,
                x: Math.round(pred.x - pred.width / 2),
                y: Math.round(pred.y - pred.height / 2),
                width: Math.round(pred.width),
                height: Math.round(pred.height),
                center_x: Math.round(pred.x),
                center_y: Math.round(pred.y),
                distance_cm: parseFloat(estimateDistance(pred.width, pred.height).toFixed(1))
            }));

            detectionData.latest = {
                timestamp: Date.now(),
                detections: detections,
                count: detections.length
            };
            detectionData.all = [...detectionData.all, ...detections];

            displayResults(detections);
            drawBoundingBoxes(detections);
            generateDataUrls();
            setStatus(`Detected ${detections.length} item(s)`);
        } else {
            setStatus('No trash detected');
            results.innerHTML = '<p class="empty-state">No trash detected</p>';
            overlay.innerHTML = '';
        }
    } catch (error) {
        setStatus('Detection failed');
        console.error('Detection error:', error);
    } finally {
        captureBtn.disabled = false;
    }
}

// Draw bounding boxes on overlay
function drawBoundingBoxes(detections) {
    overlay.innerHTML = '';
    const scaleX = video.offsetWidth / canvas.width;
    const scaleY = video.offsetHeight / canvas.height;

    detections.forEach((det) => {
        const box = document.createElement('div');
        box.className = 'bbox';
        box.style.left = (det.x * scaleX) + 'px';
        box.style.top = (det.y * scaleY) + 'px';
        box.style.width = (det.width * scaleX) + 'px';
        box.style.height = (det.height * scaleY) + 'px';

        const label = document.createElement('div');
        label.className = 'bbox-label';
        label.textContent = `${det.class} ${(det.confidence * 100).toFixed(0)}%`;

        box.appendChild(label);
        overlay.appendChild(box);
    });
}

// Display detection results
function displayResults(detections) {
    results.innerHTML = detections.map((det, index) => `
        <div class="detection-item">
            <h4>Detection ${index + 1}</h4>
            <div class="detection-row">
                <span class="detection-label">Type</span>
                <span class="detection-value">${det.class}</span>
            </div>
            <div class="detection-row">
                <span class="detection-label">Confidence</span>
                <span class="detection-value">${(det.confidence * 100).toFixed(1)}%</span>
            </div>
            <div class="detection-row">
                <span class="detection-label">Distance</span>
                <span class="detection-value">${det.distance_cm} cm</span>
            </div>
            <div class="detection-row">
                <span class="detection-label">Position</span>
                <span class="detection-value">X: ${det.center_x}, Y: ${det.center_y}</span>
            </div>
            <div class="detection-row">
                <span class="detection-label">Size</span>
                <span class="detection-value">${det.width} × ${det.height} px</span>
            </div>
        </div>
    `).join('');
}

// Handle window resize
function handleResize() {
    if (video.srcObject) {
        overlay.style.width = video.offsetWidth + 'px';
        overlay.style.height = video.offsetHeight + 'px';
    }
}

// Continuous detection functionality
let isDetecting = false;
let detectionInterval = null;

async function startContinuousDetection() {
    if (isDetecting) return;
    isDetecting = true;

    async function detect() {
        if (!isDetecting) return;

        // Capture frame from video
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];

        try {
            const response = await fetch(`${API_URL}?api_key=${API_KEY}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: imageData
            });

            const data = await response.json();

            if (data.predictions && data.predictions.length > 0) {
                const detections = data.predictions.map(pred => ({
                    class: pred.class,
                    confidence: pred.confidence,
                    x: Math.round(pred.x - pred.width / 2),
                    y: Math.round(pred.y - pred.height / 2),
                    width: Math.round(pred.width),
                    height: Math.round(pred.height),
                    center_x: Math.round(pred.x),
                    center_y: Math.round(pred.y),
                    distance_cm: parseFloat(estimateDistance(pred.width, pred.height).toFixed(1))
                }));

                detectionData.latest = {
                    timestamp: Date.now(),
                    detections: detections,
                    count: detections.length
                };
                detectionData.all = [...detectionData.all, ...detections];

                displayResults(detections);
                drawBoundingBoxes(detections);
                generateDataUrls();
                setStatus(`Detected ${detections.length} item(s)`);
            } else {
                setStatus('No trash detected - Monitoring...');
                results.innerHTML = '<p class="empty-state">No trash detected</p>';
                overlay.innerHTML = '';
            }
        } catch (error) {
            console.error('Detection error:', error);
            setStatus('Detection error - Retrying...');
        }

        // Schedule next detection if still running
        if (isDetecting) {
            setTimeout(detect, 1000); // Run detection every second
        }
    }

    // Start the detection loop
    detect();
}

// Modified stop camera function to handle continuous detection
function stopCamera() {
    isDetecting = false;
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        video.srcObject = null;
    }
    
    startBtn.disabled = false;
    stopBtn.disabled = true;
    overlay.innerHTML = '';
    setStatus('Camera stopped');
}

// Event Listeners
startBtn.addEventListener('click', startCamera);
stopBtn.addEventListener('click', stopCamera);
window.addEventListener('resize', handleResize);

// Initialize
setStatus('Click "Start Camera" to begin detection');
generateDataUrls();