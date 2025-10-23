const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');

ffmpeg.setFfmpegPath(ffmpegPath);

app.commandLine.appendSwitch('ignore-gpu-blacklist');
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.disableHardwareAcceleration();

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile('renderer/index.html');
  mainWindow.webContents.openDevTools();
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

ipcMain.handle('select-video', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Videos', extensions: ['mp4', 'mov', 'avi', 'mkv', 'webm'] }
    ]
  });
  
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('select-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif'] }
    ]
  });
  
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('select-output-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory']
  });
  
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('get-video-info', async (event, videoPath) => {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) {
        reject(err);
      } else {
        const videoStream = metadata.streams.find(s => s.codec_type === 'video');
        resolve({
          duration: metadata.format.duration,
          width: videoStream.width,
          height: videoStream.height,
          fps: eval(videoStream.r_frame_rate)
        });
      }
    });
  });
});

ipcMain.handle('export-clips', async (event, { videoPath, clips, config }) => {
  const outputFolder = config.outputFolder || path.join(__dirname, 'output');
  
  if (!fs.existsSync(outputFolder)) {
    fs.mkdirSync(outputFolder, { recursive: true });
  }

  const results = [];
  
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const outputPath = path.join(outputFolder, `clip_${i + 1}_${Date.now()}.mp4`);
    
    try {
      await processClip(videoPath, clip, config, outputPath, (progress) => {
        mainWindow.webContents.send('export-progress', {
          clipIndex: i,
          progress: progress
        });
      });
      
      results.push({ success: true, path: outputPath, clipIndex: i });
    } catch (error) {
      results.push({ success: false, error: error.message, clipIndex: i });
    }
  }
  
  return results;
});

function processClip(videoPath, clip, config, outputPath, onProgress) {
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
      .setDuration(endTime - startTime)
      .size(`${aspectWidth}x${aspectHeight}`);
    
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
      .on('progress', (progress) => {
        if (onProgress) {
          onProgress(progress.percent || 0);
        }
      })
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run();
  });
}
