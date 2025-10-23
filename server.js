const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');
const cors = require('cors');

ffmpeg.setFfmpegPath(ffmpegPath);

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));
app.use('/output', express.static('output'));

if (!fs.existsSync('uploads')) {
  fs.mkdirSync('uploads', { recursive: true });
}
if (!fs.existsSync('output')) {
  fs.mkdirSync('output', { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 500 * 1024 * 1024 }
});

app.post('/api/upload-video', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado' });
    }

    const videoPath = req.file.path;
    
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) {
        return res.status(500).json({ error: 'Erro ao processar vídeo' });
      }

      const videoStream = metadata.streams.find(s => s.codec_type === 'video');
      res.json({
        path: videoPath,
        filename: req.file.filename,
        duration: metadata.format.duration,
        width: videoStream.width,
        height: videoStream.height,
        fps: eval(videoStream.r_frame_rate) || 30
      });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/upload-image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhuma imagem enviada' });
    }

    res.json({
      path: req.file.path,
      filename: req.file.filename
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/export-clips', async (req, res) => {
  try {
    const { videoPath, clips, config } = req.body;
    
    if (!fs.existsSync(videoPath)) {
      return res.status(400).json({ error: 'Vídeo não encontrado' });
    }

    const results = [];
    
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const timestamp = Date.now();
      const outputFilename = `clip_${i + 1}_${timestamp}.mp4`;
      const outputPath = path.join('output', outputFilename);
      
      try {
        await processClip(videoPath, clip, config, outputPath);
        results.push({ 
          success: true, 
          path: `/output/${outputFilename}`,
          filename: outputFilename,
          clipIndex: i 
        });
      } catch (error) {
        results.push({ 
          success: false, 
          error: error.message, 
          clipIndex: i 
        });
      }
    }
    
    res.json(results);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

function processClip(videoPath, clip, config, outputPath) {
  return new Promise((resolve, reject) => {
    const { startTime, endTime, title } = clip;
    const { aspectRatio, cropMode, watermark, extraTexts } = config;
    
    let aspectWidth, aspectHeight;
    switch (aspectRatio) {
      case 'horizontal':
        aspectWidth = 1920;
        aspectHeight = 1080;
        break;
      case 'vertical':
        aspectWidth = 1080;
        aspectHeight = 1920;
        break;
      case 'square':
        aspectWidth = 1080;
        aspectHeight = 1080;
        break;
      default:
        aspectWidth = 1920;
        aspectHeight = 1080;
    }
    
    let command = ffmpeg(videoPath)
      .setStartTime(startTime)
      .setDuration(endTime - startTime);
    
    const filterComplex = [];
    let overlayIndex = 0;
    
    if (cropMode === 'crop') {
      filterComplex.push(`[0:v]scale=${aspectWidth}:${aspectHeight}:force_original_aspect_ratio=increase,crop=${aspectWidth}:${aspectHeight}[v${overlayIndex}]`);
    } else {
      filterComplex.push(`[0:v]scale=${aspectWidth}:${aspectHeight}:force_original_aspect_ratio=decrease,pad=${aspectWidth}:${aspectHeight}:(ow-iw)/2:(oh-ih)/2:black[v${overlayIndex}]`);
    }
    
    let currentStream = `v${overlayIndex}`;
    overlayIndex++;
    
    if (title) {
      const fontSize = Math.floor(aspectHeight * 0.05);
      const escapedTitle = title.replace(/'/g, "'\\''").replace(/:/g, '\\:');
      filterComplex.push(`[${currentStream}]drawtext=text='${escapedTitle}':fontsize=${fontSize}:fontcolor=white:borderw=2:bordercolor=black:x=(w-text_w)/2:y=h*0.1[v${overlayIndex}]`);
      currentStream = `v${overlayIndex}`;
      overlayIndex++;
    }
    
    if (watermark && watermark.type === 'text' && watermark.text) {
      const fontSize = Math.floor(aspectHeight * 0.03);
      const escapedWatermark = watermark.text.replace(/'/g, "'\\''").replace(/:/g, '\\:');
      const xPos = watermark.position === 'bottom-right' ? 'w-text_w-20' : '20';
      const yPos = watermark.position === 'bottom-right' ? 'h-text_h-20' : '20';
      filterComplex.push(`[${currentStream}]drawtext=text='${escapedWatermark}':fontsize=${fontSize}:fontcolor=white@0.7:x=${xPos}:y=${yPos}[v${overlayIndex}]`);
      currentStream = `v${overlayIndex}`;
      overlayIndex++;
    }
    
    if (watermark && watermark.type === 'image' && watermark.imagePath && fs.existsSync(watermark.imagePath)) {
      const imageSize = Math.floor(aspectHeight * 0.15);
      const xPos = watermark.position === 'bottom-right' ? `W-w-20` : '20';
      const yPos = watermark.position === 'bottom-right' ? `H-h-20` : '20';
      
      command = command.input(watermark.imagePath);
      filterComplex.push(`[1:v]scale=-1:${imageSize}[watermark_scaled]`);
      filterComplex.push(`[watermark_scaled]format=rgba,colorchannelmixer=aa=0.8[watermark]`);
      filterComplex.push(`[${currentStream}][watermark]overlay=${xPos}:${yPos}[v${overlayIndex}]`);
      currentStream = `v${overlayIndex}`;
      overlayIndex++;
    }
    
    if (extraTexts && extraTexts.length > 0) {
      extraTexts.forEach((text, idx) => {
        if (text.content) {
          const fontSize = Math.floor(aspectHeight * 0.04);
          const escapedText = text.content.replace(/'/g, "'\\''").replace(/:/g, '\\:');
          const yPos = `h*0.${3 + idx * 1}`;
          filterComplex.push(`[${currentStream}]drawtext=text='${escapedText}':fontsize=${fontSize}:fontcolor=white:borderw=2:bordercolor=black:x=(w-text_w)/2:y=${yPos}[v${overlayIndex}]`);
          currentStream = `v${overlayIndex}`;
          overlayIndex++;
        }
      });
    }
    
    if (filterComplex.length > 0) {
      command = command.complexFilter(filterComplex, currentStream);
    }
    
    command
      .output(outputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .videoBitrate('2000k')
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run();
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🎬 Video Clipper rodando em http://localhost:${PORT}`);
});
