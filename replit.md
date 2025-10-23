# Video Clipper

## Overview

Video Clipper é uma aplicação web para cortar vídeos longos em múltiplos clipes curtos com preview em tempo real. A aplicação oferece uma interface estilo editor de vídeo profissional, permitindo configurar proporções, aplicar overlays de texto e imagem, e exportar clipes processados com FFmpeg.

**Status:** Aplicação web completa e funcional rodando em Express.js + Node.js

## User Preferences

Preferred communication style: Simple, everyday language (Portuguese).

## System Architecture

### Web Application Architecture

**Problem:** Criar uma aplicação para edição de vídeo com preview em tempo real e exportação via FFmpeg.

**Solution:** Aplicação web com backend Express.js e frontend HTML5/Canvas/JavaScript.

**Rationale:** A abordagem web permite acesso via navegador, processamento server-side com FFmpeg, e interface responsiva sem necessidade de instalação.

### Backend Architecture

**Express.js REST API Server**

- `POST /api/upload-video` - Upload e análise de vídeo com ffprobe
- `POST /api/upload-image` - Upload de imagens para marca d'água
- `POST /api/export-clips` - Processamento e exportação de clipes

**Key Design Decisions:**

1. **File Upload Handling**
   - Multer middleware com disk storage
   - 500MB file size limit
   - Diretórios separados: `uploads/` (vídeos/imagens) e `output/` (clipes exportados)

2. **Video Processing Pipeline**
   - FFmpeg (fluent-ffmpeg wrapper) para todas operações de vídeo
   - ffmpeg-static para FFmpeg binário bundled
   - Server-side ffprobe para extração de metadata
   - Exportação de clipes com aspect ratio configurável e overlays

3. **FFmpeg Filter Complex**
   - Crop/Fit modes com scale + crop ou scale + pad
   - Overlay de título (drawtext) com fonte e borda configuráveis
   - Marca d'água de texto (drawtext) com posicionamento e transparência
   - Marca d'água de imagem (overlay) com escala proporcional e 80% opacidade
   - Textos extras (drawtext) com posicionamento vertical sequencial

### Frontend Architecture

**Client-Side Rendering com Canvas-Based Preview**

- Pure HTML/CSS/JavaScript sem frameworks
- Canvas API para preview em tempo real com overlays
- Video player HTML5 para playback
- Event-driven architecture usando DOM event listeners

**Key Features:**

1. **Upload de Vídeo**
   - File input via JavaScript
   - Upload via FormData para backend
   - Carregamento local no player via Object URL
   - Display de metadata (duração, resolução, FPS)

2. **Sistema de Cortes**
   - Input de texto com formato: `HH:MM:SS - HH:MM:SS | Título`
   - Parse de timestamps para segundos
   - Lista de clipes com navegação (anterior/próximo)
   - Sincronização de player com clipe selecionado

3. **Preview em Tempo Real**
   - Canvas com aspect ratio configurável (16:9, 9:16, 1:1)
   - Crop mode (preenche cortando) vs Fit mode (ajusta com bordas)
   - Renderização de todos overlays em tempo real:
     - Título do clipe
     - Marca d'água de texto ou imagem
     - Textos extras múltiplos

4. **Configurações Visuais**
   - Proporção: Horizontal (16:9), Vertical (9:16), Quadrado (1:1)
   - Modo de Ajuste: Crop (preenche cortando) ou Fit (bordas pretas)
   - Marca d'água: Nenhuma, Texto ou Imagem
   - Posicionamento: Superior Esquerdo ou Inferior Direito
   - Textos extras dinâmicos

### Video Processing Details

**FFmpeg Integration**

**Processing Capabilities:**
- Aspect ratio conversion (1920x1080, 1080x1920, 1080x1080)
- Crop modes: 
  - "crop" - scale increase + crop para preencher
  - "fit" - scale decrease + pad com bordas pretas
- Overlays de texto com escape de caracteres especiais
- Overlays de imagem com escala proporcional e transparência
- Segment extraction por timestamps

**Filter Complex Example (com imagem watermark):**
```
[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080[v0]
[v0]drawtext=text='Título':fontsize=54:fontcolor=white:borderw=2:bordercolor=black:x=(w-text_w)/2:y=h*0.1[v1]
[1:v]scale=-1:162[watermark_scaled]
[watermark_scaled]format=rgba,colorchannelmixer=aa=0.8[watermark]
[v1][watermark]overlay=W-w-20:H-h-20[v2]
```

**Consistency Between Preview and Export:**
- Watermark image: altura fixa (15% do canvas/vídeo) com largura proporcional
- Watermark image opacity: 80% (ctx.globalAlpha=0.8 no canvas, colorchannelmixer=aa=0.8 no FFmpeg)
- Text sizing: baseado em porcentagem da altura do canvas/vídeo
- Positioning: mesmas fórmulas no canvas e FFmpeg

### File Storage Strategy

**Local Filesystem Organization**

- `uploads/` - Vídeos e imagens enviados pelo usuário
- `output/` - Clipes exportados (disponíveis para download)
- `public/` - Assets estáticos do frontend (HTML, CSS, JS)

**File Naming:** Timestamp + random number para unicidade.

### State Management

**Client-Side State:**
- Global variables para vídeo atual, clipes, configurações
- No state persistence (reload perde tudo)
- Configurações em objeto `config`
- Array de clipes com startTime, endTime, title

## External Dependencies

### Core Video Processing
- **ffmpeg-static** (v5.2.0) - FFmpeg binário bundled cross-platform
- **fluent-ffmpeg** (v2.1.3) - Node.js wrapper para comandos FFmpeg

### Web Server Framework
- **express** (v5.1.0) - Web server e API routing
- **cors** (v2.8.5) - Cross-Origin Resource Sharing middleware
- **multer** (v2.0.2) - Multipart form data para file uploads

### Frontend
- Vanilla JavaScript (sem frameworks)
- HTML5 Canvas API
- HTML5 Video API

### Notes on Dependencies
- Sem banco de dados - todos dados são efêmeros e baseados em arquivos
- Sem autenticação/autorização
- Sem integração com APIs externas além do FFmpeg local

## Recent Changes

**2025-10-23:** Aplicação criada e convertida de Electron para web app
- Implementação completa do backend com Express e FFmpeg
- Interface estilo editor de vídeo com preview em tempo real
- Sistema de cortes com timestamp parsing
- Marca d'água de texto e imagem com consistência preview/export
- Exportação de clipes com todos overlays aplicados
