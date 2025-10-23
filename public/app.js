let currentVideoPath = null;
let currentVideoFile = null;
let videoInfo = null;
let clips = [];
let currentClipIndex = -1;
let extraTexts = [];
let watermarkImagePath = null;
let watermarkImageElement = null;

const videoPlayer = document.getElementById('videoPlayer');
const previewCanvas = document.getElementById('previewCanvas');
const ctx = previewCanvas.getContext('2d');

const config = {
  aspectRatio: 'horizontal',
  cropMode: 'crop',
  watermark: { type: 'none' },
  extraTexts: []
};

document.getElementById('selectVideoBtn').addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'video/*';
  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      await uploadVideo(file);
    }
  };
  input.click();
});

document.getElementById('exportBtn').addEventListener('click', async () => {
  if (clips.length === 0) {
    alert('Por favor, adicione os cortes antes de exportar!');
    return;
  }
  
  updateConfig();
  
  const exportStatus = document.getElementById('exportStatus');
  exportStatus.innerHTML = '<p>Iniciando exportação...</p>';
  
  document.getElementById('exportBtn').disabled = true;
  
  try {
    const response = await fetch('/api/export-clips', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        videoPath: currentVideoPath,
        clips: clips,
        config: config
      })
    });
    
    const results = await response.json();
    
    exportStatus.innerHTML = '<h4>✅ Exportação Concluída!</h4>';
    results.forEach((result, i) => {
      if (result.success) {
        exportStatus.innerHTML += `
          <p>✅ Clipe ${i + 1}: 
            <a href="${result.path}" download="${result.filename}" style="color: #667eea;">
              Download
            </a>
          </p>
        `;
      } else {
        exportStatus.innerHTML += `<p>❌ Clipe ${i + 1}: Erro - ${result.error}</p>`;
      }
    });
  } catch (error) {
    exportStatus.innerHTML = `<p>❌ Erro na exportação: ${error.message}</p>`;
  } finally {
    document.getElementById('exportBtn').disabled = false;
  }
});

document.getElementById('parseCutsBtn').addEventListener('click', () => {
  const input = document.getElementById('cutsInput').value;
  parseCuts(input);
});

document.getElementById('prevClipBtn').addEventListener('click', () => {
  if (currentClipIndex > 0) {
    selectClip(currentClipIndex - 1);
  }
});

document.getElementById('nextClipBtn').addEventListener('click', () => {
  if (currentClipIndex < clips.length - 1) {
    selectClip(currentClipIndex + 1);
  }
});

document.getElementById('addExtraTextBtn').addEventListener('click', () => {
  addExtraText();
});

document.querySelectorAll('input[name="aspectRatio"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    config.aspectRatio = e.target.value;
    updatePreview();
  });
});

document.querySelectorAll('input[name="cropMode"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    config.cropMode = e.target.value;
    updatePreview();
  });
});

document.querySelectorAll('input[name="watermarkType"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    const type = e.target.value;
    document.getElementById('watermarkTextConfig').style.display = type === 'text' ? 'block' : 'none';
    document.getElementById('watermarkImageConfig').style.display = type === 'image' ? 'block' : 'none';
    config.watermark.type = type;
    updatePreview();
  });
});

document.getElementById('watermarkText').addEventListener('input', (e) => {
  config.watermark.text = e.target.value;
  updatePreview();
});

document.getElementById('watermarkPosition').addEventListener('change', (e) => {
  config.watermark.position = e.target.value;
  updatePreview();
});

document.getElementById('selectWatermarkImageBtn').addEventListener('click', () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      await uploadWatermarkImage(file);
    }
  };
  input.click();
});

async function uploadVideo(file) {
  const formData = new FormData();
  formData.append('video', file);
  
  try {
    document.getElementById('videoInfo').innerHTML = '<p>Carregando vídeo...</p>';
    
    const response = await fetch('/api/upload-video', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (data.error) {
      alert('Erro: ' + data.error);
      return;
    }
    
    currentVideoPath = data.path;
    currentVideoFile = file;
    videoInfo = data;
    
    const videoURL = URL.createObjectURL(file);
    videoPlayer.src = videoURL;
    videoPlayer.style.display = 'block';
    
    document.getElementById('videoInfo').innerHTML = `
      <p><strong>Vídeo carregado:</strong></p>
      <p>Nome: ${file.name}</p>
      <p>Duração: ${formatTime(data.duration)}</p>
      <p>Resolução: ${data.width}x${data.height}</p>
      <p>FPS: ${Math.round(data.fps)}</p>
    `;
    
    document.getElementById('exportBtn').disabled = false;
    
    videoPlayer.addEventListener('loadeddata', () => {
      updatePreview();
    });
    
    videoPlayer.addEventListener('timeupdate', () => {
      updatePreview();
    });
    
  } catch (error) {
    alert('Erro ao carregar vídeo: ' + error.message);
  }
}

async function uploadWatermarkImage(file) {
  const formData = new FormData();
  formData.append('image', file);
  
  try {
    const response = await fetch('/api/upload-image', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (data.error) {
      alert('Erro: ' + data.error);
      return;
    }
    
    watermarkImagePath = data.path;
    config.watermark.imagePath = data.path;
    
    watermarkImageElement = new Image();
    watermarkImageElement.onload = () => {
      updatePreview();
    };
    watermarkImageElement.src = URL.createObjectURL(file);
    
    document.getElementById('watermarkImagePreview').innerHTML = `<p>✅ ${file.name}</p>`;
    
  } catch (error) {
    alert('Erro ao carregar imagem: ' + error.message);
  }
}

function parseCuts(input) {
  clips = [];
  const lines = input.trim().split('\n');
  
  lines.forEach((line, index) => {
    const match = line.match(/(\d{2}:\d{2}:\d{2})\s*-\s*(\d{2}:\d{2}:\d{2})\s*\|\s*(.+)/);
    if (match) {
      const startTime = timeToSeconds(match[1]);
      const endTime = timeToSeconds(match[2]);
      const title = match[3].trim();
      
      clips.push({
        id: index,
        startTime: startTime,
        endTime: endTime,
        duration: endTime - startTime,
        title: title
      });
    }
  });
  
  renderClipsList();
  renderProcessedClipsList();
  
  if (clips.length > 0) {
    selectClip(0);
  }
}

function renderClipsList() {
  const clipsList = document.getElementById('clipsList');
  
  if (clips.length === 0) {
    clipsList.innerHTML = '<p style="color: #888; font-size: 12px;">Nenhum corte processado ainda.</p>';
    return;
  }
  
  clipsList.innerHTML = clips.map((clip, index) => `
    <div class="clip-item ${index === currentClipIndex ? 'active' : ''}" data-index="${index}">
      <div class="clip-item-title">${clip.title}</div>
      <div class="clip-item-time">${formatTime(clip.startTime)} - ${formatTime(clip.endTime)} (${formatTime(clip.duration)})</div>
    </div>
  `).join('');
  
  document.querySelectorAll('.clip-item').forEach(item => {
    item.addEventListener('click', () => {
      selectClip(parseInt(item.dataset.index));
    });
  });
}

function renderProcessedClipsList() {
  const processedClipsList = document.getElementById('processedClipsList');
  
  if (clips.length === 0) {
    processedClipsList.innerHTML = '<p style="color: #888; font-size: 12px;">Nenhum clipe processado.</p>';
    return;
  }
  
  processedClipsList.innerHTML = clips.map((clip, index) => `
    <div class="processed-clip-item">
      <div class="processed-clip-number">Clipe ${index + 1}</div>
      <div class="processed-clip-title">${clip.title}</div>
      <div class="processed-clip-time">${formatTime(clip.startTime)} - ${formatTime(clip.endTime)}</div>
    </div>
  `).join('');
}

function selectClip(index) {
  currentClipIndex = index;
  const clip = clips[index];
  
  if (videoPlayer && clip) {
    videoPlayer.currentTime = clip.startTime;
  }
  
  document.getElementById('currentClipInfo').textContent = `Clipe ${index + 1}: ${clip.title}`;
  document.getElementById('prevClipBtn').disabled = index === 0;
  document.getElementById('nextClipBtn').disabled = index === clips.length - 1;
  
  renderClipsList();
  updatePreview();
}

function addExtraText() {
  const id = extraTexts.length;
  extraTexts.push({ id, content: '' });
  renderExtraTextsList();
}

function removeExtraText(id) {
  extraTexts = extraTexts.filter(t => t.id !== id);
  renderExtraTextsList();
  updateConfig();
  updatePreview();
}

function renderExtraTextsList() {
  const extraTextsList = document.getElementById('extraTextsList');
  
  if (extraTexts.length === 0) {
    extraTextsList.innerHTML = '<p style="color: #888; font-size: 12px;">Nenhum texto extra adicionado.</p>';
    return;
  }
  
  extraTextsList.innerHTML = extraTexts.map(text => `
    <div class="extra-text-item">
      <input type="text" value="${text.content}" data-id="${text.id}" class="extra-text-input" placeholder="Digite o texto...">
      <button class="remove-text-btn" data-id="${text.id}">✕</button>
    </div>
  `).join('');
  
  document.querySelectorAll('.extra-text-input').forEach(input => {
    input.addEventListener('input', (e) => {
      const id = parseInt(e.target.dataset.id);
      const text = extraTexts.find(t => t.id === id);
      if (text) {
        text.content = e.target.value;
        updateConfig();
        updatePreview();
      }
    });
  });
  
  document.querySelectorAll('.remove-text-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      removeExtraText(parseInt(e.target.dataset.id));
    });
  });
}

function updateConfig() {
  config.extraTexts = extraTexts.filter(t => t.content.trim() !== '');
  config.watermark = {
    type: document.querySelector('input[name="watermarkType"]:checked').value,
    text: document.getElementById('watermarkText').value,
    position: document.getElementById('watermarkPosition').value,
    imagePath: watermarkImagePath
  };
}

function updatePreview() {
  if (!videoPlayer || !videoPlayer.readyState || videoPlayer.readyState < 2) {
    return;
  }
  
  updateConfig();
  
  let canvasWidth, canvasHeight;
  switch (config.aspectRatio) {
    case 'horizontal':
      canvasWidth = 1920;
      canvasHeight = 1080;
      break;
    case 'vertical':
      canvasWidth = 1080;
      canvasHeight = 1920;
      break;
    case 'square':
      canvasWidth = 1080;
      canvasHeight = 1080;
      break;
  }
  
  previewCanvas.width = canvasWidth;
  previewCanvas.height = canvasHeight;
  
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  
  const videoAspect = videoPlayer.videoWidth / videoPlayer.videoHeight;
  const canvasAspect = canvasWidth / canvasHeight;
  
  let drawWidth, drawHeight, drawX, drawY;
  
  if (config.cropMode === 'crop') {
    if (videoAspect > canvasAspect) {
      drawHeight = canvasHeight;
      drawWidth = drawHeight * videoAspect;
      drawX = (canvasWidth - drawWidth) / 2;
      drawY = 0;
    } else {
      drawWidth = canvasWidth;
      drawHeight = drawWidth / videoAspect;
      drawX = 0;
      drawY = (canvasHeight - drawHeight) / 2;
    }
  } else {
    if (videoAspect > canvasAspect) {
      drawWidth = canvasWidth;
      drawHeight = drawWidth / videoAspect;
      drawX = 0;
      drawY = (canvasHeight - drawHeight) / 2;
    } else {
      drawHeight = canvasHeight;
      drawWidth = drawHeight * videoAspect;
      drawX = (canvasWidth - drawWidth) / 2;
      drawY = 0;
    }
  }
  
  ctx.drawImage(videoPlayer, drawX, drawY, drawWidth, drawHeight);
  
  if (currentClipIndex >= 0 && clips[currentClipIndex]) {
    const clip = clips[currentClipIndex];
    drawText(clip.title, canvasWidth / 2, canvasHeight * 0.1, canvasHeight * 0.05, 'center', '#fff', true);
  }
  
  if (config.watermark.type === 'text' && config.watermark.text) {
    const fontSize = canvasHeight * 0.03;
    const padding = 20;
    let x, y;
    
    if (config.watermark.position === 'bottom-right') {
      x = canvasWidth - padding;
      y = canvasHeight - padding;
      drawText(config.watermark.text, x, y, fontSize, 'right', 'rgba(255, 255, 255, 0.7)', false);
    } else {
      x = padding;
      y = padding + fontSize;
      drawText(config.watermark.text, x, y, fontSize, 'left', 'rgba(255, 255, 255, 0.7)', false);
    }
  }
  
  if (config.watermark.type === 'image' && watermarkImageElement && watermarkImageElement.complete) {
    const imageHeight = canvasHeight * 0.15;
    const imageWidth = (watermarkImageElement.width / watermarkImageElement.height) * imageHeight;
    const padding = 20;
    let x, y;
    
    if (config.watermark.position === 'bottom-right') {
      x = canvasWidth - imageWidth - padding;
      y = canvasHeight - imageHeight - padding;
    } else {
      x = padding;
      y = padding;
    }
    
    ctx.globalAlpha = 0.8;
    ctx.drawImage(watermarkImageElement, x, y, imageWidth, imageHeight);
    ctx.globalAlpha = 1.0;
  }
  
  config.extraTexts.forEach((text, index) => {
    if (text.content) {
      const fontSize = canvasHeight * 0.04;
      const y = canvasHeight * (0.3 + index * 0.1);
      drawText(text.content, canvasWidth / 2, y, fontSize, 'center', '#fff', true);
    }
  });
}

function drawText(text, x, y, fontSize, align, color, border) {
  ctx.font = `bold ${fontSize}px Arial`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  
  if (border) {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.strokeText(text, x, y);
  }
  
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function timeToSeconds(timeStr) {
  const parts = timeStr.split(':').map(Number);
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

renderExtraTextsList();
