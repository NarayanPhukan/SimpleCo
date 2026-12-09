import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../services/api';
import { IconGift, IconPrinter, IconSparkles, IconTrash, IconUpload, IconWhatsApp } from './Icons';

const CUSTOM_TEMPLATES_STORAGE_KEY = 'bgc_custom_birthday_templates_v1';
const CUSTOM_EMBLEMS_STORAGE_KEY = 'bgc_custom_birthday_emblems_v1';

const SEAL_COLORS = [
  { id: 'crimson', name: 'Crimson Wax', base: '#9E2A2B', highlight: '#C84B4C', deep: '#631415', foil: '#F9E4B7' },
  { id: 'gold', name: 'Antique Gold', base: '#B8925A', highlight: '#DFC186', deep: '#7C5D32', foil: '#FFF9EC' },
  { id: 'navy', name: 'Midnight Navy', base: '#263B59', highlight: '#435F87', deep: '#132033', foil: '#F5DFAD' },
  { id: 'blush', name: 'Blush Rose', base: '#C46D7A', highlight: '#E59AA5', deep: '#883F4B', foil: '#FFF4F6' },
  { id: 'sage', name: 'Sage Moss', base: '#4D6E55', highlight: '#71967A', deep: '#2D4734', foil: '#F6FAF5' }
];

const CARD_THEMES = [
  {
    id: 'cream_gold',
    name: 'Atelier Cream & Gold',
    bgTop: '#FBF8F2',
    bgBottom: '#F3EBDD',
    frameOuter: '#B8925A',
    frameInner: '#D6B98C',
    accent: '#9E4B3A',
    ink: '#263B59',
    muted: '#6E6356',
    pillBg: '#EFE4D2',
    pillBorder: '#B8925A',
    floralPrimary: '#C69B83',
    floralSecondary: '#B8925A'
  },
  {
    id: 'blush_rose',
    name: 'Blush Rose & Yarn',
    bgTop: '#FFF7F8',
    bgBottom: '#FCEAEF',
    frameOuter: '#C46D7A',
    frameInner: '#E7B3BC',
    accent: '#9E3B4D',
    ink: '#3C2329',
    muted: '#7E5E64',
    pillBg: '#F9DCE2',
    pillBorder: '#C46D7A',
    floralPrimary: '#D97F8E',
    floralSecondary: '#E7B3BC'
  },
  {
    id: 'navy_champagne',
    name: 'Midnight Velvet & Gold',
    bgTop: '#1E3048',
    bgBottom: '#142032',
    frameOuter: '#DFC186',
    frameInner: '#8D7A58',
    accent: '#F1D79E',
    ink: '#FAF6EE',
    muted: '#C8D0DC',
    pillBg: '#273D5C',
    pillBorder: '#DFC186',
    floralPrimary: '#DFC186',
    floralSecondary: '#A88E5B'
  },
  {
    id: 'sage_botanical',
    name: 'Sage Botanical',
    bgTop: '#F5F8F3',
    bgBottom: '#E7EFE4',
    frameOuter: '#4D6E55',
    frameInner: '#98B29D',
    accent: '#B57B38',
    ink: '#243629',
    muted: '#5D6E61',
    pillBg: '#DFEBDC',
    pillBorder: '#4D6E55',
    floralPrimary: '#D4A148',
    floralSecondary: '#6B8F72'
  }
];

const OVERLAY_STYLES = [
  {
    id: 'dark_ink_frost',
    label: 'Frost Cream + Dark Ink',
    backdropRgb: '252, 249, 244',
    defaultOpacity: 78,
    ink: '#222834',
    accent: '#9E3B4D',
    muted: '#5C544B',
    frameOuter: '#B8925A',
    frameInner: '#D6B98C',
    pillBg: '#EFE4D2',
    pillBorder: '#B8925A',
    shadow: false
  },
  {
    id: 'light_ink_veil',
    label: 'Dark Veil + Gold/White',
    backdropRgb: '18, 24, 38',
    defaultOpacity: 68,
    ink: '#FFFFFF',
    accent: '#F6D38A',
    muted: '#DCE3EE',
    frameOuter: '#F1D79E',
    frameInner: '#B59B6B',
    pillBg: 'rgba(255,255,255,0.14)',
    pillBorder: '#F1D79E',
    shadow: true
  },
  {
    id: 'crisp_white_glow',
    label: 'White Text + Soft Shadow',
    backdropRgb: '15, 20, 32',
    defaultOpacity: 24,
    ink: '#FFFFFF',
    accent: '#FFD3DF',
    muted: '#F1F5F9',
    frameOuter: '#FFFFFF',
    frameInner: 'rgba(255,255,255,0.6)',
    pillBg: 'rgba(15, 20, 32, 0.58)',
    pillBorder: '#FFFFFF',
    shadow: true
  },
  {
    id: 'clean_navy_direct',
    label: 'Clean Navy (Light BG)',
    backdropRgb: '255, 255, 255',
    defaultOpacity: 15,
    ink: '#1F3047',
    accent: '#A13A50',
    muted: '#4B5563',
    frameOuter: '#263B59',
    frameInner: '#94A3B8',
    pillBg: 'rgba(255,255,255,0.84)',
    pillBorder: '#263B59',
    shadow: false
  }
];

const MESSAGE_PRESETS = [
  {
    label: 'Warm Atelier Wish',
    headline: 'Happy Birthday',
    message:
      'Wishing you a year wrapped in warmth, gentle joys, and handmade moments that stay with you forever. Thank you for letting our little studio be part of your celebrations.'
  },
  {
    label: 'Gift Enclosure Note',
    headline: 'A Birthday Keepsake',
    message:
      'Every stitch in this creation was crocheted with care just for your special day. May your year ahead bloom with sunshine, laughter, and cozy memories.'
  },
  {
    label: 'VIP Customer Appreciation',
    headline: 'Warmest Birthday Wishes',
    message:
      'Celebrating you today! We are truly grateful for your love and support for BabyyGurll. Wishing you endless happiness, health, and beautiful surprises ahead.'
  },
  {
    label: 'Short & Sweet',
    headline: 'Happy Birthday!',
    message:
      'Sending sunlit wishes, handmade love, and all things bright on your birthday. Hope your day feels as special as you are.'
  }
];

function loadLocalCustomTemplates() {
  try {
    const raw = localStorage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveLocalCustomTemplates(list) {
  try {
    localStorage.setItem(CUSTOM_TEMPLATES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

function loadLocalCustomEmblems() {
  try {
    const raw = localStorage.getItem(CUSTOM_EMBLEMS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveLocalCustomEmblems(list) {
  try {
    localStorage.setItem(CUSTOM_EMBLEMS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

function processTemplateImageFile(file, maxDim = 1600) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        let targetW = img.naturalWidth || 1200;
        let targetH = img.naturalHeight || 1680;
        if (targetW > maxDim || targetH > maxDim) {
          const scale = maxDim / Math.max(targetW, targetH);
          targetW = Math.round(targetW * scale);
          targetH = Math.round(targetH * scale);
        }
        const offscreen = document.createElement('canvas');
        offscreen.width = targetW;
        offscreen.height = targetH;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl: String(reader.result || ''),
            orientation: targetH >= targetW ? 'portrait' : 'landscape'
          });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
        const dataUrl = isPng
          ? offscreen.toDataURL('image/png')
          : offscreen.toDataURL('image/jpeg', 0.88);
        resolve({
          dataUrl,
          orientation: targetH >= targetW ? 'portrait' : 'landscape'
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function wrapParagraphs(ctx, text, maxWidth) {
  const lines = [];
  const paragraphs = String(text || '').split('\n');
  paragraphs.forEach((para, idx) => {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      if (idx > 0 && idx < paragraphs.length - 1) lines.push('');
      return;
    }
    let currentLine = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const testLine = `${currentLine} ${words[i]}`;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  });
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(ctx, img, targetW, targetH) {
  const imgW = img.naturalWidth || img.width || targetW;
  const imgH = img.naturalHeight || img.height || targetH;
  const scale = Math.max(targetW / imgW, targetH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const offsetX = (targetW - drawW) / 2;
  const offsetY = (targetH - drawH) / 2;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

function drawCrochetFlower(ctx, cx, cy, outerRadius, primaryColor, secondaryColor) {
  ctx.save();
  ctx.translate(cx, cy);
  const petals = 8;
  for (let i = 0; i < petals; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / petals);
    ctx.beginPath();
    ctx.ellipse(0, -outerRadius * 0.56, outerRadius * 0.28, outerRadius * 0.44, 0, 0, Math.PI * 2);
    ctx.fillStyle = primaryColor;
    ctx.globalAlpha = 0.24;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = primaryColor;
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, outerRadius * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = secondaryColor;
  ctx.globalAlpha = 0.95;
  ctx.fill();
  ctx.restore();
}

function drawCornerFlourish(ctx, x, y, scaleX, scaleY, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scaleX, scaleY);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.globalAlpha = 0.72;

  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.quadraticCurveTo(0, 0, 44, 0);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(14, 14, 6, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(28, 12);
  ctx.quadraticCurveTo(52, 8, 66, 22);
  ctx.moveTo(12, 28);
  ctx.quadraticCurveTo(8, 52, 22, 66);
  ctx.stroke();
  ctx.restore();
}

function drawMarkedLetterEmblem(ctx, x, y, radius, state, customEmblemImg) {
  if (!state.emblemType || state.emblemType === 'none') return;

  const monogram =
    (state.emblemText && state.emblemText.trim().slice(0, 3).toUpperCase()) ||
    (state.toName && state.toName.trim().slice(0, 1).toUpperCase()) ||
    'B';

  const sealColor = SEAL_COLORS.find(c => c.id === state.emblemColorId) || SEAL_COLORS[0];

  ctx.save();
  ctx.translate(x, y);

  if (state.emblemType === 'custom_emblem' && customEmblemImg) {
    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;

    const imgW = customEmblemImg.naturalWidth || customEmblemImg.width || radius * 2;
    const imgH = customEmblemImg.naturalHeight || customEmblemImg.height || radius * 2;
    const maxBox = radius * 2.15;
    const scale = Math.min(maxBox / imgW, maxBox / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    ctx.drawImage(customEmblemImg, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
    return;
  }

  if (state.emblemType === 'wax_seal') {
    if (state.emblemPosition === 'bottom_right' || state.emblemPosition === 'top_right') {
      ctx.rotate(-0.1);
    }

    ctx.save();
    ctx.shadowColor = 'rgba(18, 14, 12, 0.36)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 8;

    const lobes = 16;
    ctx.beginPath();
    for (let i = 0; i <= 360; i += 4) {
      const angle = (i * Math.PI) / 180;
      const wobble =
        radius *
        (0.95 +
          0.06 * Math.sin(angle * lobes + 0.4) +
          0.03 * Math.cos(angle * 7 - 0.8));
      const px = Math.cos(angle) * wobble;
      const py = Math.sin(angle) * wobble;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(-radius * 0.25, -radius * 0.28, radius * 0.12, 0, 0, radius * 1.05);
    grad.addColorStop(0, sealColor.highlight);
    grad.addColorStop(0.55, sealColor.base);
    grad.addColorStop(1, sealColor.deep);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.74, 0, Math.PI * 2);
    ctx.fillStyle = sealColor.deep;
    ctx.globalAlpha = 0.26;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.lineWidth = Math.max(2.5, radius * 0.045);
    ctx.strokeStyle = sealColor.highlight;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.64, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = sealColor.foil;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;

    const fontScale = monogram.length === 1 ? 0.78 : monogram.length === 2 ? 0.58 : 0.44;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 700 ${Math.round(radius * fontScale)}px Georgia, "Times New Roman", serif`;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillText(monogram, 1.5, 2.5);

    ctx.fillStyle = sealColor.foil;
    ctx.fillText(monogram, 0, 1);

    ctx.restore();
    return;
  }

  if (state.emblemPosition === 'bottom_right' || state.emblemPosition === 'top_right') {
    ctx.rotate(-0.08);
  }
  ctx.save();
  ctx.shadowColor = 'rgba(20, 24, 34, 0.14)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 252, 246, 0.92)';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = sealColor.base;
  ctx.lineWidth = Math.max(2.5, radius * 0.045);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.77, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = -2; i <= 2; i += 1) {
    const angleTop = -Math.PI / 2 + i * 0.22;
    const angleBot = Math.PI / 2 + i * 0.22;
    ctx.fillStyle = sealColor.base;
    ctx.beginPath();
    ctx.arc(Math.cos(angleTop) * radius * 0.61, Math.sin(angleTop) * radius * 0.61, 2.4, 0, Math.PI * 2);
    ctx.arc(Math.cos(angleBot) * radius * 0.61, Math.sin(angleBot) * radius * 0.61, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const crestScale = monogram.length === 1 ? 0.72 : monogram.length === 2 ? 0.54 : 0.42;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = sealColor.base;
  ctx.font = `700 ${Math.round(radius * crestScale)}px Georgia, "Times New Roman", serif`;
  ctx.fillText(monogram, 0, 2);

  ctx.restore();
}

function renderBirthdayCardToCanvas(canvas, state, theme, customImg, customEmblemImg, websiteQrImg) {
  if (!canvas || !theme) return;
  const isPortrait = state.orientation !== 'landscape';
  const width = isPortrait ? 1200 : 1680;
  const height = isPortrait ? 1680 : 1200;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isCustom = Boolean(state.customTemplateId && customImg);
  const overlayStyle = OVERLAY_STYLES.find(s => s.id === state.overlayStyleId) || OVERLAY_STYLES[0];
  const palette = isCustom ? overlayStyle : theme;

  // 1. Background gradient base (shows through smoothly when custom template opacity < 100%)
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (isCustom) {
    const templateAlpha = Math.max(0.05, Math.min(1, Number(state.templateOpacity ?? 100) / 100));
    ctx.save();
    ctx.globalAlpha = templateAlpha;
    drawCoverImage(ctx, customImg, width, height);
    ctx.restore();
  }

  // 2. Stitched Outer & Hairline Inner Frame
  const outerPad = isPortrait ? 56 : 52;
  if (!isCustom || state.showBorder) {
    ctx.save();
    ctx.strokeStyle = palette.frameOuter;
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 9]);
    drawRoundedRect(ctx, outerPad, outerPad, width - outerPad * 2, height - outerPad * 2, 24);
    ctx.stroke();
    ctx.restore();

    const innerPad = outerPad + 20;
    ctx.save();
    ctx.strokeStyle = palette.frameInner;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, innerPad, innerPad, width - innerPad * 2, height - innerPad * 2, 16);
    ctx.stroke();
    ctx.restore();

    if (!isCustom) {
      const cornerInset = innerPad + 20;
      drawCornerFlourish(ctx, cornerInset, cornerInset, 1, 1, palette.frameOuter);
      drawCornerFlourish(ctx, width - cornerInset, cornerInset, -1, 1, palette.frameOuter);
      drawCornerFlourish(ctx, cornerInset, height - cornerInset, 1, -1, palette.frameOuter);
      drawCornerFlourish(ctx, width - cornerInset, height - cornerInset, -1, -1, palette.frameOuter);
    }
  }

  const cx = width / 2;
  const maxTextWidth = isPortrait ? 840 : 1180;
  const msgFontSize = isPortrait ? 33 : 30;
  const lineHeight = isPortrait ? 50 : 44;
  ctx.font = `400 ${msgFontSize}px Georgia, "Times New Roman", serif`;
  const lines = wrapParagraphs(ctx, state.message, maxTextWidth).slice(0, isPortrait ? 7 : 5);
  const hasPromo = Boolean(state.promoCode && state.promoCode.trim());

  const hasTopEmblem = state.emblemType && state.emblemType !== 'none' && state.emblemPosition === 'top_center';
  const hasBottomCenterEmblem = state.emblemType && state.emblemType !== 'none' && state.emblemPosition === 'bottom_center';

  // Calculate vertical text layout block
  let blockStartY = isPortrait ? 186 : 148;
  const crestBlockH = hasTopEmblem
    ? (isPortrait ? 156 : 122)
    : (!isCustom || state.showAtelierHeader)
      ? (isPortrait ? 130 : 102)
      : 0;
  const headlineH = isPortrait ? 102 : 84;
  const recipientH = isPortrait ? 88 : 72;
  const msgBlockH = lines.length * lineHeight;
  const promoBlockH = hasPromo ? (isPortrait ? 166 : 136) : 0;
  const signatureH = (isPortrait ? 116 : 98) + (hasBottomCenterEmblem ? 100 : 0);
  const totalContentH = crestBlockH + headlineH + recipientH + msgBlockH + promoBlockH + signatureH;

  if (isCustom) {
    const safeTop = outerPad + 54;
    const safeBottom = height - outerPad - 82;
    if (state.textPosition === 'top') {
      blockStartY = safeTop;
    } else if (state.textPosition === 'bottom') {
      blockStartY = Math.max(safeTop, safeBottom - totalContentH);
    } else {
      blockStartY = Math.max(safeTop, (height - totalContentH) / 2);
    }

    // Translucent backdrop box behind text for high readability on anime/illustrated templates
    if (state.backdropOpacity > 0) {
      const boxPadX = isPortrait ? 80 : 95;
      const boxPadY = 44;
      const boxW = Math.min(width - (outerPad + 44) * 2, maxTextWidth + boxPadX * 2);
      const boxX = cx - boxW / 2;
      const boxY = Math.max(outerPad + 28, blockStartY - boxPadY);
      const boxH = Math.min(height - outerPad - 58 - boxY, totalContentH + boxPadY * 1.6);

      ctx.save();
      ctx.fillStyle = `rgba(${overlayStyle.backdropRgb}, ${Math.min(0.95, state.backdropOpacity / 100)})`;
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 24);
      ctx.fill();
      ctx.strokeStyle = palette.frameInner;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Apply crisp text shadow when backdrop is subtle on custom art
  ctx.save();
  if (isCustom && overlayStyle.shadow && state.backdropOpacity < 60) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;
  }

  let cursorY = blockStartY;

  // 3. Optional Atelier Crest & Header
  if (hasTopEmblem) {
    cursorY += isPortrait ? 24 : 18;
    const radiusMap = { sm: isPortrait ? 52 : 44, md: isPortrait ? 68 : 56, lg: isPortrait ? 84 : 70 };
    const topRadius = radiusMap[state.emblemSize] || radiusMap.md;
    drawMarkedLetterEmblem(ctx, cx, cursorY, topRadius, state, customEmblemImg);
    cursorY += topRadius + (isPortrait ? 56 : 42);
    if (!isCustom || state.showAtelierHeader) {
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.muted;
      ctx.font = `600 ${isPortrait ? 21 : 19}px Inter, system-ui, -apple-system, sans-serif`;
      ctx.fillText('B A B Y Y G U R L L   •   T H E   C R O C H E T   A T E L I E R', cx, cursorY);
      cursorY += isPortrait ? 84 : 68;
    } else {
      cursorY += isPortrait ? 46 : 36;
    }
  } else if (!isCustom || state.showAtelierHeader) {
    if (!isCustom) {
      drawCrochetFlower(ctx, cx, cursorY, isPortrait ? 44 : 36, theme.floralPrimary, theme.floralSecondary);
      cursorY += isPortrait ? 86 : 70;
    } else {
      cursorY += 26;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.muted;
    ctx.font = `600 ${isPortrait ? 21 : 19}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillText('B A B Y Y G U R L L   •   T H E   C R O C H E T   A T E L I E R', cx, cursorY);

    ctx.save();
    ctx.strokeStyle = palette.frameInner;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 170, cursorY + 24);
    ctx.lineTo(cx + 170, cursorY + 24);
    ctx.stroke();
    ctx.restore();

    cursorY += isPortrait ? 112 : 90;
  } else {
    cursorY += isPortrait ? 72 : 58;
  }

  // 4. Main Headline
  ctx.textAlign = 'center';
  ctx.fillStyle = palette.ink;
  ctx.font = `italic 400 ${isPortrait ? 88 : 74}px Georgia, "Times New Roman", serif`;
  ctx.fillText(state.headline.trim() || 'Happy Birthday', cx, cursorY);
  cursorY += isPortrait ? 92 : 76;

  // 5. Recipient Name
  const recipientDisplay = state.toName.trim() ? `Dear ${state.toName.trim()},` : 'Dear Friend,';
  ctx.fillStyle = palette.accent;
  ctx.font = `600 ${isPortrait ? 50 : 42}px Georgia, "Times New Roman", serif`;
  ctx.fillText(recipientDisplay, cx, cursorY);
  cursorY += isPortrait ? 86 : 68;

  // 6. Heartfelt Message
  ctx.font = `400 ${msgFontSize}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = palette.ink;
  lines.forEach((line) => {
    if (line) {
      ctx.fillText(line, cx, cursorY);
    }
    cursorY += lineHeight;
  });

  // 7. Optional Birthday Promo Voucher Pill
  if (hasPromo) {
    const pillW = isPortrait ? 680 : 720;
    const pillH = isPortrait ? 124 : 106;
    const pillX = cx - pillW / 2;
    const pillY = cursorY + (isPortrait ? 20 : 14);

    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = palette.pillBg;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 16);
    ctx.fill();

    ctx.strokeStyle = palette.pillBorder;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    drawRoundedRect(ctx, pillX + 8, pillY + 8, pillW - 16, pillH - 16, 12);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = palette.muted;
    ctx.font = `700 ${isPortrait ? 19 : 17}px Inter, system-ui, -apple-system, sans-serif`;
    const giftCaption = state.promoOffer?.trim()
      ? `A BIRTHDAY TREAT FOR YOU • ${state.promoOffer.trim().toUpperCase()}`
      : 'A LITTLE BIRTHDAY TREAT FROM OUR STUDIO';
    ctx.fillText(giftCaption, cx, pillY + (isPortrait ? 44 : 38));

    ctx.fillStyle = palette.ink;
    ctx.font = `800 ${isPortrait ? 36 : 32}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillText(`CODE: ${state.promoCode.trim().toUpperCase()}`, cx, pillY + (isPortrait ? 92 : 80));

    cursorY = pillY + pillH + (isPortrait ? 48 : 34);
  } else {
    cursorY += isPortrait ? 42 : 28;
  }

  // 8. Signature
  ctx.fillStyle = palette.accent;
  ctx.font = `italic 400 ${isPortrait ? 32 : 28}px Georgia, "Times New Roman", serif`;
  ctx.fillText('With handmade love,', cx, cursorY);

  ctx.fillStyle = palette.ink;
  ctx.font = `700 ${isPortrait ? 32 : 28}px Georgia, "Times New Roman", serif`;
  ctx.fillText(state.fromName.trim() || 'BabyyGurll Crochet Studio', cx, cursorY + (isPortrait ? 46 : 40));

  // 9. Bottom Provenance Footer
  const footerTextParts = [
    state.dateLabel?.trim() || null,
    'Handmade in North Lakhimpur, Assam'
  ].filter(Boolean);
  ctx.fillStyle = palette.muted;
  ctx.font = `600 ${isPortrait ? 19 : 17}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.fillText(footerTextParts.join('  •  '), cx, height - outerPad - 40);

  ctx.restore();

  // 10. Non-top-center Emblem / Marked Letter Seal
  if (state.emblemType && state.emblemType !== 'none' && state.emblemPosition !== 'top_center') {
    const sizeScale = { sm: 68, md: 90, lg: 112 };
    const radius = sizeScale[state.emblemSize] || 90;
    let ex = width - outerPad - 138;
    let ey = height - outerPad - 152;
    if (state.emblemPosition === 'top_right') {
      ex = width - outerPad - 138;
      ey = outerPad + 138;
    } else if (state.emblemPosition === 'bottom_center') {
      ex = cx;
      ey = Math.min(height - outerPad - 125, cursorY + (isPortrait ? 132 : 108));
    }
    drawMarkedLetterEmblem(ctx, ex, ey, radius, state, customEmblemImg);
  }

  // 11. Website QR Code Card (Bottom Left)
  if (state.showWebsiteQr !== false && websiteQrImg) {
    const qrSize = isPortrait ? 118 : 108;
    const pad = 12;
    const boxW = qrSize + pad * 2;
    const boxH = qrSize + pad * 2 + 28;
    const qx = outerPad + 34;
    const qy = height - outerPad - boxH - 28;

    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = palette.frameOuter || '#B8925A';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, qx, qy, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.drawImage(websiteQrImg, qx + pad, qy + pad, qrSize, qrSize);

    ctx.fillStyle = '#202020';
    ctx.textAlign = 'center';
    ctx.font = `700 ${isPortrait ? 12 : 11}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillText('SCAN TO VISIT STORE', qx + boxW / 2, qy + pad + qrSize + 15);
    ctx.restore();
  }
}

export const BirthdayCardStudio = ({
  customers = [],
  orders = [],
  coupons = [],
  initialPreset = null,
  savedCustomTemplates = [],
  savedCustomEmblems = [],
  onCustomTemplatesSaved,
  onCustomEmblemsSaved,
  onShowToast,
  C
}) => {
  const previewCanvasRef = useRef(null);
  const templateFileInputRef = useRef(null);
  const emblemFileInputRef = useRef(null);

  const [customTemplates, setCustomTemplates] = useState(() => {
    if (Array.isArray(savedCustomTemplates) && savedCustomTemplates.length > 0) {
      saveLocalCustomTemplates(savedCustomTemplates);
      return savedCustomTemplates;
    }
    return loadLocalCustomTemplates();
  });
  const [customEmblems, setCustomEmblems] = useState(() => {
    if (Array.isArray(savedCustomEmblems) && savedCustomEmblems.length > 0) {
      saveLocalCustomEmblems(savedCustomEmblems);
      return savedCustomEmblems;
    }
    return loadLocalCustomEmblems();
  });
  const [newTemplateName, setNewTemplateName] = useState('');
  const [uploadingTemplate, setUploadingTemplate] = useState(false);
  const [uploadingEmblem, setUploadingEmblem] = useState(false);
  const [loadedTemplateImg, setLoadedTemplateImg] = useState(null);
  const [loadedEmblemImg, setLoadedEmblemImg] = useState(null);
  const [loadedQrImg, setLoadedQrImg] = useState(null);

  const [cardState, setCardState] = useState(() => ({
    toName: initialPreset?.toName || '',
    phone: initialPreset?.phone || '',
    headline: 'Happy Birthday',
    message: MESSAGE_PRESETS[0].message,
    fromName: 'BabyyGurll Crochet Studio',
    promoCode: '',
    promoOffer: '',
    dateLabel: initialPreset?.orderId
      ? `Order #${initialPreset.orderId}`
      : new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    themeId: 'cream_gold',
    customTemplateId: '',
    overlayStyleId: 'dark_ink_frost',
    backdropOpacity: 76,
    templateOpacity: 100,
    textPosition: 'center',
    showBorder: true,
    showAtelierHeader: true,
    showWebsiteQr: true,
    emblemType: 'wax_seal',
    emblemText: initialPreset?.toName ? initialPreset.toName.trim().slice(0, 1).toUpperCase() : '',
    emblemColorId: 'crimson',
    emblemPosition: 'bottom_right',
    emblemSize: 'md',
    customEmblemId: '',
    orientation: 'portrait'
  }));

  const activeTheme = CARD_THEMES.find(t => t.id === cardState.themeId) || CARD_THEMES[0];
  const activeCustomTemplate = customTemplates.find(t => t.id === cardState.customTemplateId) || null;
  const activeCustomEmblem = customEmblems.find(e => e.id === cardState.customEmblemId) || null;

  useEffect(() => {
    if (!activeCustomTemplate?.imageDataUrl) {
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        setLoadedTemplateImg(img);
      }
    };
    img.src = activeCustomTemplate.imageDataUrl;
    return () => {
      cancelled = true;
    };
  }, [activeCustomTemplate?.imageDataUrl]);

  useEffect(() => {
    if (!activeCustomEmblem?.imageDataUrl) {
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        setLoadedEmblemImg(img);
      }
    };
    img.src = activeCustomEmblem.imageDataUrl;
    return () => {
      cancelled = true;
    };
  }, [activeCustomEmblem?.imageDataUrl]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL('https://babyygurlcrochet.vercel.app/', {
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#202020', light: '#FFFFFF' }
    })
      .then((dataUrl) => {
        if (cancelled) return;
        const img = new Image();
        img.onload = () => {
          if (!cancelled) setLoadedQrImg(img);
        };
        img.src = dataUrl;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const imgToDraw = cardState.customTemplateId ? loadedTemplateImg : null;
    const emblemToDraw = cardState.emblemType === 'custom_emblem' && cardState.customEmblemId ? loadedEmblemImg : null;
    renderBirthdayCardToCanvas(previewCanvasRef.current, cardState, activeTheme, imgToDraw, emblemToDraw, loadedQrImg);
  }, [cardState, activeTheme, loadedTemplateImg, loadedEmblemImg, loadedQrImg]);

  const persistCustomTemplates = async (nextList) => {
    setCustomTemplates(nextList);
    saveLocalCustomTemplates(nextList);
    try {
      await api.updateSettings({ customBirthdayTemplates: nextList });
      onCustomTemplatesSaved?.(nextList);
    } catch {
      // Local storage already saved it cleanly if backend persistence is unavailable
    }
  };

  const handleUploadTemplateFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingTemplate(true);
    try {
      const processed = await processTemplateImageFile(file);
      const rawBaseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const tplName = newTemplateName.trim() || rawBaseName || `Custom Template ${customTemplates.length + 1}`;
      const newTemplate = {
        id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: tplName,
        imageDataUrl: processed.dataUrl,
        orientation: processed.orientation,
        createdAt: new Date().toISOString()
      };
      const nextList = [newTemplate, ...customTemplates];
      await persistCustomTemplates(nextList);
      setNewTemplateName('');
      setCardState(prev => ({
        ...prev,
        customTemplateId: newTemplate.id,
        orientation: newTemplate.orientation
      }));
      onShowToast?.(`Uploaded "${tplName}" template!`, '✓');
    } catch (err) {
      onShowToast?.(err.message || 'Could not upload template image', '!');
    } finally {
      setUploadingTemplate(false);
      if (e.target) e.target.value = '';
    }
  };

  const persistCustomEmblems = async (nextList) => {
    setCustomEmblems(nextList);
    saveLocalCustomEmblems(nextList);
    try {
      await api.updateSettings({ customBirthdayEmblems: nextList });
      onCustomEmblemsSaved?.(nextList);
    } catch {
      // Local storage keeps custom emblems persisted cleanly
    }
  };

  const handleUploadEmblemFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEmblem(true);
    try {
      const processed = await processTemplateImageFile(file, 640);
      const rawBaseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const newEmblem = {
        id: `emb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: rawBaseName || `Emblem ${customEmblems.length + 1}`,
        imageDataUrl: processed.dataUrl,
        createdAt: new Date().toISOString()
      };
      const nextList = [newEmblem, ...customEmblems];
      await persistCustomEmblems(nextList);
      setCardState(prev => ({
        ...prev,
        emblemType: 'custom_emblem',
        customEmblemId: newEmblem.id
      }));
      onShowToast?.(`Uploaded "${newEmblem.name}" emblem!`, '✓');
    } catch (err) {
      onShowToast?.(err.message || 'Could not upload emblem image', '!');
    } finally {
      setUploadingEmblem(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleDeleteCustomEmblem = async (embId, embName) => {
    const nextList = customEmblems.filter(item => item.id !== embId);
    await persistCustomEmblems(nextList);
    if (cardState.customEmblemId === embId) {
      setCardState(prev => ({ ...prev, customEmblemId: nextList[0]?.id || '', emblemType: nextList[0] ? 'custom_emblem' : 'wax_seal' }));
    }
    onShowToast?.(`Removed "${embName}" emblem`, '✓');
  };

  const handleDeleteCustomTemplate = async (tplId, tplName) => {
    const nextList = customTemplates.filter(t => t.id !== tplId);
    await persistCustomTemplates(nextList);
    if (cardState.customTemplateId === tplId) {
      setCardState(prev => ({ ...prev, customTemplateId: '' }));
    }
    onShowToast?.(`Removed "${tplName}" template`, '✓');
  };

  const formatCouponOffer = (coupon) => {
    if (!coupon) return '';
    if (coupon.discountType === 'free_shipping') return 'Complimentary Shipping';
    if (coupon.discountType === 'percentage') return `${coupon.discountValue}% Off`;
    return `₹${coupon.discountValue} Off`;
  };

  const handleSelectCustomer = (email) => {
    if (!email) return;
    const cust = customers.find(c => c.email === email);
    if (!cust) return;
    setCardState(prev => ({
      ...prev,
      toName: cust.name || prev.toName,
      phone: cust.phone || ''
    }));
  };

  const handleSelectOrder = (orderId) => {
    if (!orderId) return;
    const ord = orders.find(o => o.orderId === orderId);
    if (!ord) return;
    setCardState(prev => ({
      ...prev,
      toName: ord.shippingAddress?.recipientName || ord.userName || prev.toName,
      phone: ord.shippingAddress?.phone || prev.phone,
      dateLabel: `Order #${ord.orderId}`
    }));
  };

  const handleSelectCoupon = (code) => {
    if (!code) {
      setCardState(prev => ({ ...prev, promoCode: '', promoOffer: '' }));
      return;
    }
    const found = coupons.find(c => c.code === code);
    setCardState(prev => ({
      ...prev,
      promoCode: code,
      promoOffer: found ? formatCouponOffer(found) : prev.promoOffer
    }));
  };

  const handleDownloadPNG = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const safeName = (cardState.toName.trim() || 'Guest').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const url = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = `BabyyGurll_Birthday_Card_${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onShowToast?.('High-resolution birthday card downloaded (.PNG)', '✓');
  };

  const handlePrintCard = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const win = window.open('', '_blank', 'width=960,height=960');
    if (!win) {
      onShowToast?.('Please allow popups to open the print preview window', '!');
      return;
    }
    const isLandscape = cardState.orientation === 'landscape';
    win.document.write(`<!doctype html>
<html>
  <head>
    <title>Birthday Card — ${cardState.toName || 'BabyyGurll Studio'}</title>
    <style>
      @page { size: ${isLandscape ? 'landscape' : 'portrait'}; margin: 8mm; }
      html, body { margin: 0; padding: 0; background: #ffffff; height: 100%; display: flex; align-items: center; justify-content: center; }
      img { max-width: 100%; max-height: 96vh; width: auto; height: auto; display: block; box-shadow: none; }
    </style>
  </head>
  <body>
    <img id="bday-card" src="${dataUrl}" alt="BabyyGurll Birthday Card" />
    <script>
      const img = document.getElementById('bday-card');
      img.onload = function() {
        setTimeout(function() { window.focus(); window.print(); }, 150);
      };
    </script>
  </body>
</html>`);
    win.document.close();
  };

  const buildGreetingText = () => {
    const namePart = cardState.toName.trim() ? `Dear ${cardState.toName.trim()},` : 'Warm wishes,';
    const promoPart = cardState.promoCode.trim()
      ? `\n\n🎁 A little birthday treat for you: use code *${cardState.promoCode.trim().toUpperCase()}*${cardState.promoOffer ? ` (${cardState.promoOffer})` : ''} on BabyyGurll!`
      : '';
    return `${cardState.headline} 🎂\n\n${namePart}\n${cardState.message}${promoPart}\n\nWith love,\n${cardState.fromName || 'BabyyGurll Crochet Studio'}`;
  };

  const handleCopyWish = async () => {
    try {
      await navigator.clipboard.writeText(buildGreetingText());
      onShowToast?.('Birthday wish copied to clipboard', '✓');
    } catch {
      onShowToast?.('Could not access clipboard automatically', '!');
    }
  };

  const cleanPhone = (cardState.phone || '').replace(/[^0-9]/g, '');
  const waHref = `https://wa.me/${cleanPhone ? (cleanPhone.startsWith('91') ? cleanPhone : `91${cleanPhone}`) : ''}?text=${encodeURIComponent(buildGreetingText())}`;

  const inputStyle = {
    width: '100%',
    padding: '0.62rem 0.78rem',
    borderRadius: '8px',
    border: `1px solid ${C.border}`,
    background: '#FFFFFF',
    fontSize: '0.84rem',
    color: C.textPrimary,
    boxSizing: 'border-box'
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.78rem',
    fontWeight: 700,
    color: C.textPrimary,
    marginBottom: '0.35rem'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: C.navy, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <IconGift size={20} />
            <span>Birthday Card Studio</span>
          </h3>
          <span style={{ fontSize: '0.82rem', color: C.textSecondary }}>
            Choose a studio theme or upload custom anime / illustrated templates for printable &amp; digital keepsakes
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleCopyWish}
            style={{
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: `1px solid ${C.border}`,
              background: C.surface,
              color: C.textPrimary,
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer'
            }}
          >
            Copy Wish Text
          </button>
          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: '1px solid #BBF7D0',
              background: C.successBg,
              color: C.success,
              fontWeight: 700,
              fontSize: '0.82rem',
              textDecoration: 'none'
            }}
          >
            <IconWhatsApp size={15} />
            <span>Send on WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={handlePrintCard}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: `1px solid ${C.navy}`,
              background: C.surface,
              color: C.navy,
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer'
            }}
          >
            <IconPrinter size={15} />
            <span>Print Card</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPNG}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.6rem 1.15rem',
              borderRadius: '8px',
              border: 'none',
              background: C.navy,
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer'
            }}
          >
            <IconSparkles size={15} />
            <span>Download Card (.PNG)</span>
          </button>
        </div>
      </div>

      {/* Studio 2-Column Workspace */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem', alignItems: 'start' }}>
        {/* Left: Controls Panel */}
        <div style={{ background: C.surface, borderRadius: '14px', border: `1px solid ${C.border}`, padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* Quick Pre-fill */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', padding: '0.85rem', background: C.bg, borderRadius: '10px', border: `1px solid ${C.border}` }}>
            <div>
              <label style={labelStyle}>Load from Customer</label>
              <select
                defaultValue=""
                onChange={e => handleSelectCustomer(e.target.value)}
                style={inputStyle}
              >
                <option value="">Select customer...</option>
                {customers.map((cust, i) => (
                  <option key={`${cust.email}-${i}`} value={cust.email}>
                    {cust.name} ({cust.totalOrders} order{cust.totalOrders > 1 ? 's' : ''})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Load from Recent Order</label>
              <select
                defaultValue=""
                onChange={e => handleSelectOrder(e.target.value)}
                style={inputStyle}
              >
                <option value="">Select order...</option>
                {orders.slice(0, 30).map((ord) => (
                  <option key={ord.orderId} value={ord.orderId}>
                    #{ord.orderId} — {ord.shippingAddress?.recipientName || ord.userName || 'Guest'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Built-in Themes */}
          <div>
            <label style={labelStyle}>Atelier Themes</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              {CARD_THEMES.map(theme => {
                const selected = !cardState.customTemplateId && cardState.themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setCardState(prev => ({ ...prev, themeId: theme.id, customTemplateId: '' }))}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.6rem 0.75rem',
                      borderRadius: '8px',
                      border: selected ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                      background: selected ? 'rgba(38, 59, 89, 0.05)' : '#FFFFFF',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <span
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        background: `linear-gradient(135deg, ${theme.bgTop}, ${theme.bgBottom})`,
                        border: `2px solid ${theme.frameOuter}`,
                        flexShrink: 0
                      }}
                    />
                    <span style={{ fontSize: '0.78rem', fontWeight: selected ? 700 : 600, color: C.textPrimary }}>
                      {theme.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Uploaded Templates (Anime, Illustrations, Custom Art) */}
          <div style={{ padding: '0.95rem', background: '#F8FAFC', borderRadius: '10px', border: `1px dashed ${C.accent}`, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div>
                <label style={{ ...labelStyle, marginBottom: '2px' }}>Custom Uploaded Templates (Anime, Art, Illustrations)</label>
                <span style={{ fontSize: '0.72rem', color: C.textSecondary }}>
                  Upload PNG / JPG / WEBP artwork to reuse across birthday cards
                </span>
              </div>
              {customTemplates.length > 0 && (
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: C.navy, background: '#E2E8F0', padding: '2px 8px', borderRadius: '999px' }}>
                  {customTemplates.length} saved
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Template name (e.g. Sakura Anime)"
                value={newTemplateName}
                onChange={e => setNewTemplateName(e.target.value)}
                style={{ ...inputStyle, flex: 1, minWidth: '170px' }}
              />
              <input
                ref={templateFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadTemplateFile}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                disabled={uploadingTemplate}
                onClick={() => templateFileInputRef.current?.click()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.62rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: C.navy,
                  color: '#FFFFFF',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: uploadingTemplate ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <IconUpload size={14} />
                <span>{uploadingTemplate ? 'Uploading…' : 'Upload Template'}</span>
              </button>
            </div>

            {customTemplates.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(125px, 1fr))', gap: '0.6rem' }}>
                {customTemplates.map(tpl => {
                  const selected = cardState.customTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      style={{
                        position: 'relative',
                        borderRadius: '8px',
                        border: selected ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                        background: '#FFFFFF',
                        overflow: 'hidden',
                        boxShadow: selected ? '0 4px 12px rgba(38,59,89,0.14)' : 'none'
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setCardState(prev => ({
                            ...prev,
                            customTemplateId: tpl.id,
                            orientation: tpl.orientation || prev.orientation
                          }))
                        }
                        style={{
                          width: '100%',
                          padding: 0,
                          border: 'none',
                          background: 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                          display: 'block'
                        }}
                      >
                        <img
                          src={tpl.imageDataUrl}
                          alt={tpl.name}
                          style={{ width: '100%', height: '78px', objectFit: 'cover', display: 'block' }}
                        />
                        <div style={{ padding: '0.4rem 0.5rem' }}>
                          <div style={{ fontSize: '0.73rem', fontWeight: 700, color: C.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {tpl.name}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: C.textSecondary, textTransform: 'capitalize' }}>
                            {tpl.orientation || 'portrait'}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomTemplate(tpl.id, tpl.name)}
                        title={`Delete ${tpl.name}`}
                        style={{
                          position: 'absolute',
                          top: '4px',
                          right: '4px',
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          border: 'none',
                          background: 'rgba(15, 23, 42, 0.72)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <IconTrash size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Overlay & Readability Settings when Custom Template is active */}
            {activeCustomTemplate && (
              <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label style={labelStyle}>Text Readability Style over Artwork</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                    {OVERLAY_STYLES.map(st => {
                      const active = cardState.overlayStyleId === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            setCardState(prev => ({
                              ...prev,
                              overlayStyleId: st.id,
                              backdropOpacity: st.defaultOpacity
                            }))
                          }
                          style={{
                            padding: '0.45rem 0.6rem',
                            borderRadius: '6px',
                            border: active ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                            background: active ? 'rgba(38,59,89,0.06)' : '#FFFFFF',
                            color: active ? C.navy : C.textSecondary,
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', alignItems: 'center' }}>
                  <div>
                    <label style={labelStyle}>Template Opacity ({cardState.templateOpacity}%)</label>
                    <input
                      type="range"
                      min="5"
                      max="100"
                      value={cardState.templateOpacity}
                      onChange={e => setCardState(prev => ({ ...prev, templateOpacity: Number(e.target.value) }))}
                      style={{ width: '100%' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: C.textSecondary }}>
                      <span>Watermark</span>
                      <span>Full Artwork</span>
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Text Box Backdrop ({cardState.backdropOpacity}%)</label>
                    <input
                      type="range"
                      min="0"
                      max="92"
                      value={cardState.backdropOpacity}
                      onChange={e => setCardState(prev => ({ ...prev, backdropOpacity: Number(e.target.value) }))}
                      style={{ width: '100%' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: C.textSecondary }}>
                      <span>Clear</span>
                      <span>Frosted</span>
                    </div>
                  </div>
                </div>

                <div>
                  <label style={labelStyle}>Text Position</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.3rem' }}>
                    {['top', 'center', 'bottom'].map(pos => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setCardState(prev => ({ ...prev, textPosition: pos }))}
                        style={{
                          padding: '0.38rem 0',
                          borderRadius: '6px',
                          border: cardState.textPosition === pos ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                          background: cardState.textPosition === pos ? C.navy : '#FFFFFF',
                          color: cardState.textPosition === pos ? '#FFFFFF' : C.textSecondary,
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          textTransform: 'capitalize',
                          cursor: 'pointer'
                        }}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.76rem', fontWeight: 600, color: C.textPrimary, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={cardState.showBorder}
                      onChange={e => setCardState(prev => ({ ...prev, showBorder: e.target.checked }))}
                    />
                    <span>Show Stitched Frame</span>
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.76rem', fontWeight: 600, color: C.textPrimary, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={cardState.showAtelierHeader}
                      onChange={e => setCardState(prev => ({ ...prev, showAtelierHeader: e.target.checked }))}
                    />
                    <span>Show Atelier Crest Header</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Orientation */}
          <div>
            <label style={labelStyle}>Card Format</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              {[
                { id: 'portrait', label: 'Portrait Greeting Card (5×7)' },
                { id: 'landscape', label: 'Landscape Parcel Card (7×5)' }
              ].map(fmt => {
                const selected = cardState.orientation === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setCardState(prev => ({ ...prev, orientation: fmt.id }))}
                    style={{
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      border: selected ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                      background: selected ? 'rgba(38, 59, 89, 0.06)' : '#FFFFFF',
                      color: selected ? C.navy : C.textSecondary,
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer'
                    }}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Letter Emblem / Marked Letter Wax Seal */}
          <div style={{ padding: '0.95rem', background: '#FDFBF7', borderRadius: '10px', border: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div>
              <label style={{ ...labelStyle, marginBottom: '2px' }}>Letter Emblem / Marked Seal</label>
              <span style={{ fontSize: '0.72rem', color: C.textSecondary }}>
                Seal the birthday card like a marked letter with a monogram wax seal, crest stamp, or custom emblem image
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              {[
                { id: 'none', label: 'No Emblem' },
                { id: 'wax_seal', label: 'Wax Seal (Marked Letter)' },
                { id: 'royal_crest', label: 'Atelier Crest Stamp' },
                { id: 'custom_emblem', label: 'Upload Custom Emblem' }
              ].map(opt => {
                const active = cardState.emblemType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCardState(prev => ({ ...prev, emblemType: opt.id }))}
                    style={{
                      padding: '0.5rem 0.65rem',
                      borderRadius: '8px',
                      border: active ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                      background: active ? 'rgba(38, 59, 89, 0.06)' : '#FFFFFF',
                      color: active ? C.navy : C.textPrimary,
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {cardState.emblemType !== 'none' && (
              <>
                {(cardState.emblemType === 'wax_seal' || cardState.emblemType === 'royal_crest') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.65rem', alignItems: 'center' }}>
                      <div>
                        <label style={labelStyle}>Marked Letter (1–3)</label>
                        <input
                          type="text"
                          maxLength={3}
                          placeholder={(cardState.toName.trim().slice(0, 1) || 'B').toUpperCase()}
                          value={cardState.emblemText}
                          onChange={e => setCardState(prev => ({ ...prev, emblemText: e.target.value.toUpperCase() }))}
                          style={{ ...inputStyle, textTransform: 'uppercase', fontWeight: 700, textAlign: 'center', letterSpacing: '0.08em' }}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Seal / Stamp Color</label>
                        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', paddingTop: '2px' }}>
                          {SEAL_COLORS.map(sc => {
                            const selected = cardState.emblemColorId === sc.id;
                            return (
                              <button
                                key={sc.id}
                                type="button"
                                title={sc.name}
                                onClick={() => setCardState(prev => ({ ...prev, emblemColorId: sc.id }))}
                                style={{
                                  width: '28px',
                                  height: '28px',
                                  borderRadius: '50%',
                                  background: sc.base,
                                  border: selected ? `3px solid ${C.navy}` : '2px solid #FFFFFF',
                                  boxShadow: '0 0 0 1px rgba(0,0,0,0.16)',
                                  cursor: 'pointer'
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {cardState.emblemType === 'custom_emblem' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <input
                      ref={emblemFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUploadEmblemFile}
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      disabled={uploadingEmblem}
                      onClick={() => emblemFileInputRef.current?.click()}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.45rem',
                        padding: '0.55rem 0.9rem',
                        borderRadius: '8px',
                        border: `1px solid ${C.navy}`,
                        background: '#FFFFFF',
                        color: C.navy,
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: uploadingEmblem ? 'not-allowed' : 'pointer'
                      }}
                    >
                      <IconUpload size={14} />
                      <span>{uploadingEmblem ? 'Uploading emblem…' : 'Upload Emblem / Seal PNG'}</span>
                    </button>

                    {customEmblems.length > 0 && (
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {customEmblems.map(emb => {
                          const selected = cardState.customEmblemId === emb.id;
                          return (
                            <div
                              key={emb.id}
                              style={{
                                position: 'relative',
                                width: '64px',
                                height: '64px',
                                borderRadius: '8px',
                                border: selected ? `2px solid ${C.navy}` : `1px solid ${C.border}`,
                                background: '#FFFFFF',
                                overflow: 'hidden'
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => setCardState(prev => ({ ...prev, customEmblemId: emb.id }))}
                                title={emb.name}
                                style={{ width: '100%', height: '100%', padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}
                              >
                                <img src={emb.imageDataUrl} alt={emb.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCustomEmblem(emb.id, emb.name)}
                                title={`Remove ${emb.name}`}
                                style={{
                                  position: 'absolute',
                                  top: '2px',
                                  right: '2px',
                                  width: '18px',
                                  height: '18px',
                                  borderRadius: '50%',
                                  border: 'none',
                                  background: 'rgba(15,23,42,0.75)',
                                  color: '#FFFFFF',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer'
                                }}
                              >
                                <IconTrash size={10} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '0.65rem', alignItems: 'end' }}>
                  <div>
                    <label style={labelStyle}>Emblem Placement</label>
                    <select
                      value={cardState.emblemPosition}
                      onChange={e => setCardState(prev => ({ ...prev, emblemPosition: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="bottom_right">Bottom Right (Letter Corner)</option>
                      <option value="bottom_center">Bottom Center (Sealed Base)</option>
                      <option value="top_center">Top Center (Header Crest)</option>
                      <option value="top_right">Top Right (Corner Stamp)</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Size</label>
                    <select
                      value={cardState.emblemSize}
                      onChange={e => setCardState(prev => ({ ...prev, emblemSize: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="sm">Small</option>
                      <option value="md">Medium</option>
                      <option value="lg">Large</option>
                    </select>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Recipient & Headline */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>Recipient Name *</label>
              <input
                type="text"
                placeholder="e.g. Ananya"
                value={cardState.toName}
                onChange={e => setCardState(prev => ({ ...prev, toName: e.target.value }))}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Card Headline</label>
              <input
                type="text"
                placeholder="Happy Birthday"
                value={cardState.headline}
                onChange={e => setCardState(prev => ({ ...prev, headline: e.target.value }))}
                style={inputStyle}
              />
            </div>
          </div>

          {/* Quick Message Presets */}
          <div>
            <label style={labelStyle}>Message Presets</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {MESSAGE_PRESETS.map(preset => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCardState(prev => ({ ...prev, headline: preset.headline, message: preset.message }))}
                  style={{
                    padding: '0.35rem 0.65rem',
                    borderRadius: '6px',
                    border: `1px solid ${C.border}`,
                    background: C.bg,
                    color: C.navy,
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Personal Message */}
          <div>
            <label style={labelStyle}>Birthday Note / Message</label>
            <textarea
              rows={4}
              value={cardState.message}
              onChange={e => setCardState(prev => ({ ...prev, message: e.target.value }))}
              placeholder="Write a warm birthday message..."
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
            />
          </div>

          {/* Optional Promo Gift Attachment */}
          <div style={{ padding: '0.85rem', background: C.bg, borderRadius: '10px', border: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ ...labelStyle, margin: 0 }}>Optional Gift Promo Code on Card</label>
              {cardState.promoCode && (
                <button
                  type="button"
                  onClick={() => setCardState(prev => ({ ...prev, promoCode: '', promoOffer: '' }))}
                  style={{ background: 'none', border: 'none', color: C.danger, fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  Clear Code
                </button>
              )}
            </div>
            <select
              value={coupons.some(c => c.code === cardState.promoCode) ? cardState.promoCode : ''}
              onChange={e => handleSelectCoupon(e.target.value)}
              style={inputStyle}
            >
              <option value="">No promo voucher attached</option>
              {coupons.filter(c => c.isActive !== false && !(c.isOneTimeUse && Number(c.usageCount) >= 1)).map(c => (
                <option key={c._id || c.code} value={c.code}>
                  {c.code} — {formatCouponOffer(c)}{c.isOneTimeUse ? ' (One-Time)' : ''}
                </option>
              ))}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <input
                type="text"
                placeholder="Or custom code (e.g. BDAY15)"
                value={cardState.promoCode}
                onChange={e => setCardState(prev => ({ ...prev, promoCode: e.target.value.toUpperCase() }))}
                style={{ ...inputStyle, textTransform: 'uppercase' }}
              />
              <input
                type="text"
                placeholder="Offer text (e.g. 15% Off)"
                value={cardState.promoOffer}
                onChange={e => setCardState(prev => ({ ...prev, promoOffer: e.target.value }))}
                style={inputStyle}
              />
            </div>
          </div>

          {/* Signature, Date Label, WhatsApp Phone */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={labelStyle}>Signed By (From)</label>
              <input
                type="text"
                value={cardState.fromName}
                onChange={e => setCardState(prev => ({ ...prev, fromName: e.target.value }))}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Footer Date / Order Tag</label>
              <input
                type="text"
                placeholder="e.g. December 2026"
                value={cardState.dateLabel}
                onChange={e => setCardState(prev => ({ ...prev, dateLabel: e.target.value }))}
                style={inputStyle}
              />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Recipient Phone (Optional, for WhatsApp)</label>
            <input
              type="text"
              placeholder="+91 98..."
              value={cardState.phone}
              onChange={e => setCardState(prev => ({ ...prev, phone: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: C.textPrimary,
              cursor: 'pointer',
              padding: '0.6rem 0.75rem',
              background: C.bg,
              borderRadius: '8px',
              border: `1px solid ${C.border}`
            }}
          >
            <input
              type="checkbox"
              checked={cardState.showWebsiteQr !== false}
              onChange={e => setCardState(prev => ({ ...prev, showWebsiteQr: e.target.checked }))}
              style={{ width: '16px', height: '16px', accentColor: C.navy, cursor: 'pointer' }}
            />
            <span>Include Storefront QR Code (https://babyygurlcrochet.vercel.app/)</span>
          </label>
        </div>

        {/* Right: Live High-Resolution Card Preview */}
        <div
          style={{
            background: C.surface,
            borderRadius: '14px',
            border: `1px solid ${C.border}`,
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem'
          }}
        >
          <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: C.navy }}>
              Live Print-Ready Preview ({cardState.orientation === 'landscape' ? '1680×1200' : '1200×1680'} px)
            </span>
            <span style={{ fontSize: '0.74rem', color: C.textSecondary }}>
              {activeCustomTemplate ? `Custom: ${activeCustomTemplate.name}` : activeTheme.name}
            </span>
          </div>

          <div
            style={{
              width: '100%',
              background: '#EDECE8',
              borderRadius: '12px',
              padding: '1.25rem',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center'
            }}
          >
            <canvas
              ref={previewCanvasRef}
              style={{
                width: '100%',
                maxWidth: cardState.orientation === 'landscape' ? '580px' : '420px',
                height: 'auto',
                display: 'block',
                borderRadius: '10px',
                boxShadow: '0 18px 40px rgba(20, 26, 36, 0.16)'
              }}
            />
          </div>

          <p style={{ margin: 0, fontSize: '0.76rem', color: C.textSecondary, textAlign: 'center', lineHeight: 1.5 }}>
            Tip: Upload any anime or illustrated template image above, adjust <strong>Text Position</strong> &amp; <strong>Backdrop</strong>, then download PNG or click <strong>Print Card</strong>.
          </p>
        </div>
      </div>
    </div>
  );
};
