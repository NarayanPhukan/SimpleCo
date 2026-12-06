import React, { useEffect, useRef, useState } from 'react';
import { IconGift, IconPrinter, IconSparkles, IconWhatsApp } from './Icons';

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

function renderBirthdayCardToCanvas(canvas, state, theme) {
  if (!canvas || !theme) return;
  const isPortrait = state.orientation !== 'landscape';
  const width = isPortrait ? 1200 : 1680;
  const height = isPortrait ? 1680 : 1200;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Outer handmade stitched frame
  const outerPad = isPortrait ? 56 : 52;
  ctx.save();
  ctx.strokeStyle = theme.frameOuter;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 9]);
  drawRoundedRect(ctx, outerPad, outerPad, width - outerPad * 2, height - outerPad * 2, 24);
  ctx.stroke();
  ctx.restore();

  // Inner solid hairline frame
  const innerPad = outerPad + 20;
  ctx.save();
  ctx.strokeStyle = theme.frameInner;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, innerPad, innerPad, width - innerPad * 2, height - innerPad * 2, 16);
  ctx.stroke();
  ctx.restore();

  // Corner botanical flourishes
  const cornerInset = innerPad + 20;
  drawCornerFlourish(ctx, cornerInset, cornerInset, 1, 1, theme.frameOuter);
  drawCornerFlourish(ctx, width - cornerInset, cornerInset, -1, 1, theme.frameOuter);
  drawCornerFlourish(ctx, cornerInset, height - cornerInset, 1, -1, theme.frameOuter);
  drawCornerFlourish(ctx, width - cornerInset, height - cornerInset, -1, -1, theme.frameOuter);

  const cx = width / 2;

  // Top floral motif & atelier header
  const crestY = isPortrait ? 186 : 148;
  drawCrochetFlower(ctx, cx, crestY, isPortrait ? 44 : 36, theme.floralPrimary, theme.floralSecondary);

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.muted;
  ctx.font = `600 ${isPortrait ? 22 : 20}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.fillText('B A B Y Y G U R L L   •   T H E   C R O C H E T   A T E L I E R', cx, crestY + (isPortrait ? 86 : 70));

  // Decorative hairline rule
  ctx.save();
  ctx.strokeStyle = theme.frameInner;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 170, crestY + (isPortrait ? 114 : 94));
  ctx.lineTo(cx + 170, crestY + (isPortrait ? 114 : 94));
  ctx.stroke();
  ctx.restore();

  // Main Headline
  const headlineY = isPortrait ? 425 : 322;
  ctx.fillStyle = theme.ink;
  ctx.font = `italic 400 ${isPortrait ? 92 : 78}px Georgia, "Times New Roman", serif`;
  ctx.fillText(state.headline.trim() || 'Happy Birthday', cx, headlineY);

  // Recipient Name
  const recipientDisplay = state.toName.trim() ? `Dear ${state.toName.trim()},` : 'Dear Friend,';
  const recipientY = headlineY + (isPortrait ? 105 : 82);
  ctx.fillStyle = theme.accent;
  ctx.font = `600 ${isPortrait ? 52 : 44}px Georgia, "Times New Roman", serif`;
  ctx.fillText(recipientDisplay, cx, recipientY);

  // Heartfelt Message
  const maxTextWidth = isPortrait ? 820 : 1180;
  const msgFontSize = isPortrait ? 34 : 31;
  const lineHeight = isPortrait ? 54 : 47;
  ctx.font = `400 ${msgFontSize}px Georgia, "Times New Roman", serif`;
  ctx.fillStyle = theme.ink;
  const lines = wrapParagraphs(ctx, state.message, maxTextWidth).slice(0, isPortrait ? 8 : 5);
  let cursorY = recipientY + (isPortrait ? 105 : 78);
  lines.forEach((line) => {
    if (line) {
      ctx.fillText(line, cx, cursorY);
    }
    cursorY += lineHeight;
  });

  // Optional Birthday Promo Voucher Pill
  const hasPromo = Boolean(state.promoCode && state.promoCode.trim());
  if (hasPromo) {
    const pillW = isPortrait ? 680 : 740;
    const pillH = isPortrait ? 132 : 112;
    const pillX = cx - pillW / 2;
    const pillY = Math.max(cursorY + (isPortrait ? 36 : 20), isPortrait ? height - 470 : height - 355);

    ctx.save();
    ctx.fillStyle = theme.pillBg;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 16);
    ctx.fill();

    ctx.strokeStyle = theme.pillBorder;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    drawRoundedRect(ctx, pillX + 8, pillY + 8, pillW - 16, pillH - 16, 12);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = theme.muted;
    ctx.font = `700 ${isPortrait ? 20 : 18}px Inter, system-ui, -apple-system, sans-serif`;
    const giftCaption = state.promoOffer?.trim()
      ? `A BIRTHDAY TREAT FOR YOU • ${state.promoOffer.trim().toUpperCase()}`
      : 'A LITTLE BIRTHDAY TREAT FROM OUR STUDIO';
    ctx.fillText(giftCaption, cx, pillY + (isPortrait ? 46 : 40));

    ctx.fillStyle = theme.ink;
    ctx.font = `800 ${isPortrait ? 38 : 34}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillText(`CODE: ${state.promoCode.trim().toUpperCase()}`, cx, pillY + (isPortrait ? 98 : 84));
  }

  // Signature & Footer
  const signatureY = hasPromo
    ? (isPortrait ? height - 245 : height - 185)
    : Math.min(cursorY + (isPortrait ? 90 : 58), height - (isPortrait ? 240 : 180));

  ctx.fillStyle = theme.accent;
  ctx.font = `italic 400 ${isPortrait ? 34 : 30}px Georgia, "Times New Roman", serif`;
  ctx.fillText(`With handmade love,`, cx, signatureY);

  ctx.fillStyle = theme.ink;
  ctx.font = `700 ${isPortrait ? 34 : 30}px Georgia, "Times New Roman", serif`;
  ctx.fillText(state.fromName.trim() || 'BabyyGurll Crochet Studio', cx, signatureY + (isPortrait ? 48 : 42));

  // Bottom provenance watermark
  const footerTextParts = [
    state.dateLabel?.trim() || null,
    'Handmade in North Lakhimpur, Assam'
  ].filter(Boolean);
  ctx.fillStyle = theme.muted;
  ctx.font = `500 ${isPortrait ? 20 : 18}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.fillText(footerTextParts.join('  •  '), cx, height - outerPad - 46);
}

export const BirthdayCardStudio = ({
  customers = [],
  orders = [],
  coupons = [],
  initialPreset = null,
  onShowToast,
  C
}) => {
  const previewCanvasRef = useRef(null);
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
    orientation: 'portrait'
  }));

  const activeTheme = CARD_THEMES.find(t => t.id === cardState.themeId) || CARD_THEMES[0];

  useEffect(() => {
    renderBirthdayCardToCanvas(previewCanvasRef.current, cardState, activeTheme);
  }, [cardState, activeTheme]);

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
            Design bespoke printable parcel inserts and digital birthday keepsake cards for customers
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

          {/* Theme Swatches */}
          <div>
            <label style={labelStyle}>Card Theme</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              {CARD_THEMES.map(theme => {
                const selected = cardState.themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setCardState(prev => ({ ...prev, themeId: theme.id }))}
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
              {activeTheme.name}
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
            Tip: Download as PNG to share digitally or click <strong>Print Card</strong> to print a physical keepsake card for parcel packaging.
          </p>
        </div>
      </div>
    </div>
  );
};
