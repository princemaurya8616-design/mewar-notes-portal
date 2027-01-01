const STRUCTURED_PREFIX = '::MU_FMT::';

export function encodeStructuredMessageBody({
  topCaption = '',
  bottomCaption = '',
  boldTop = false,
  boldBottom = false,
  batchId = '',
} = {}) {
  const cleanTop = String(topCaption || '').trim();
  const cleanBottom = String(bottomCaption || '').trim();
  const cleanBatch = String(batchId || '').trim();

  // Keep simple plain messages completely raw when no formatting/title/batch is active
  if (!cleanTop && !boldTop && !boldBottom && !cleanBatch) {
    return cleanBottom;
  }

  const payload = {};
  if (cleanTop) payload.t = cleanTop;
  if (boldTop) payload.bt = 1;
  if (cleanBottom) payload.b = cleanBottom;
  if (boldBottom) payload.bb = 1;
  if (cleanBatch) payload.g = cleanBatch;

  return `${STRUCTURED_PREFIX}${JSON.stringify(payload)}`;
}

export function parseStructuredMessageBody(rawBody) {
  const raw = String(rawBody || '');
  if (!raw.startsWith(STRUCTURED_PREFIX)) {
    const trimmed = raw.trim();
    return {
      isStructured: false,
      topCaption: '',
      boldTop: false,
      bottomCaption: trimmed,
      boldBottom: false,
      batchId: '',
      plainText: trimmed,
    };
  }

  try {
    const parsed = JSON.parse(raw.slice(STRUCTURED_PREFIX.length));
    const topCaption = String(parsed?.t || '').trim();
    const bottomCaption = String(parsed?.b || '').trim();
    const plainText = [topCaption, bottomCaption].filter(Boolean).join('\n');
    return {
      isStructured: true,
      topCaption,
      boldTop: Boolean(parsed?.bt),
      bottomCaption,
      boldBottom: Boolean(parsed?.bb),
      batchId: String(parsed?.g || '').trim(),
      plainText,
    };
  } catch {
    const trimmed = raw.trim();
    return {
      isStructured: false,
      topCaption: '',
      boldTop: false,
      bottomCaption: trimmed,
      boldBottom: false,
      batchId: '',
      plainText: trimmed,
    };
  }
}

export function getLinkBrandMeta(href) {
  let hostname = '';
  let pathname = '';
  try {
    const parsed = new URL(String(href || '').trim());
    hostname = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    pathname = parsed.pathname.toLowerCase();
  } catch {
    return {
      platform: 'Web Link',
      hostname: 'External Link',
      faviconUrl: '',
      accent: '#6d1b7b',
      tint: '#f3e6f9',
      shortCode: 'WEB',
    };
  }

  const faviconUrl = hostname
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`
    : '';

  if (hostname === 'youtu.be' || hostname.endsWith('youtube.com')) {
    return {
      platform: 'YouTube Video',
      hostname,
      faviconUrl,
      accent: '#dc2626',
      tint: '#fee2e2',
      shortCode: 'YT',
    };
  }
  if (hostname === 'drive.google.com') {
    return {
      platform: 'Google Drive',
      hostname,
      faviconUrl,
      accent: '#1d4ed8',
      tint: '#dbeafe',
      shortCode: 'DRV',
    };
  }
  if (hostname === 'docs.google.com') {
    const isForm = pathname.includes('/forms');
    const isSheet = pathname.includes('/spreadsheets');
    const isSlides = pathname.includes('/presentation');
    return {
      platform: isForm
        ? 'Google Form'
        : isSheet
          ? 'Google Sheets'
          : isSlides
            ? 'Google Slides'
            : 'Google Docs',
      hostname,
      faviconUrl,
      accent: isForm ? '#7c3aed' : isSheet ? '#15803d' : isSlides ? '#b45309' : '#2563eb',
      tint: isForm ? '#ede9fe' : isSheet ? '#dcfce7' : isSlides ? '#fef3c7' : '#dbeafe',
      shortCode: isForm ? 'FRM' : isSheet ? 'XLS' : isSlides ? 'PPT' : 'DOC',
    };
  }
  if (hostname === 'classroom.google.com') {
    return {
      platform: 'Google Classroom',
      hostname,
      faviconUrl,
      accent: '#15803d',
      tint: '#dcfce7',
      shortCode: 'CLS',
    };
  }
  if (hostname === 'meet.google.com') {
    return {
      platform: 'Google Meet',
      hostname,
      faviconUrl,
      accent: '#0f766e',
      tint: '#ccfbf1',
      shortCode: 'MEET',
    };
  }
  if (hostname === 'zoom.us' || hostname.endsWith('.zoom.us')) {
    return {
      platform: 'Zoom Meeting',
      hostname,
      faviconUrl,
      accent: '#2563eb',
      tint: '#dbeafe',
      shortCode: 'ZOOM',
    };
  }
  if (hostname === 'github.com' || hostname.endsWith('.github.io')) {
    return {
      platform: 'GitHub',
      hostname,
      faviconUrl,
      accent: '#1e293b',
      tint: '#e2e8f0',
      shortCode: 'GIT',
    };
  }
  if (hostname.endsWith('linkedin.com')) {
    return {
      platform: 'LinkedIn',
      hostname,
      faviconUrl,
      accent: '#0369a1',
      tint: '#e0f2fe',
      shortCode: 'IN',
    };
  }
  if (hostname.endsWith('wikipedia.org')) {
    return {
      platform: 'Wikipedia',
      hostname,
      faviconUrl,
      accent: '#334155',
      tint: '#f1f5f9',
      shortCode: 'WIKI',
    };
  }
  if (hostname === 'wa.me' || hostname.endsWith('whatsapp.com')) {
    return {
      platform: 'WhatsApp',
      hostname,
      faviconUrl,
      accent: '#15803d',
      tint: '#dcfce7',
      shortCode: 'WA',
    };
  }
  if (hostname === 't.me' || hostname.endsWith('telegram.me') || hostname.endsWith('telegram.org')) {
    return {
      platform: 'Telegram',
      hostname,
      faviconUrl,
      accent: '#0284c7',
      tint: '#e0f2fe',
      shortCode: 'TG',
    };
  }
  if (hostname.endsWith('instagram.com')) {
    return {
      platform: 'Instagram',
      hostname,
      faviconUrl,
      accent: '#be185d',
      tint: '#fce7f3',
      shortCode: 'IG',
    };
  }
  if (hostname.includes('mewaruniversity')) {
    return {
      platform: 'Mewar University',
      hostname,
      faviconUrl,
      accent: '#6d1b7b',
      tint: '#f3e6f9',
      shortCode: 'MU',
    };
  }
  if (
    hostname.includes('nptel') ||
    hostname.includes('swayam') ||
    hostname.includes('coursera') ||
    hostname.includes('udemy') ||
    hostname.includes('geeksforgeeks') ||
    hostname.includes('w3schools')
  ) {
    return {
      platform: hostname.split('.')[0].toUpperCase(),
      hostname,
      faviconUrl,
      accent: '#4338ca',
      tint: '#e0e7ff',
      shortCode: 'EDU',
    };
  }

  const parts = hostname.split('.').filter(Boolean);
  const baseLabel = parts.length >= 2 ? parts[parts.length - 2] : parts[0] || 'Link';
  const platform = baseLabel.charAt(0).toUpperCase() + baseLabel.slice(1);
  return {
    platform,
    hostname,
    faviconUrl,
    accent: '#6d1b7b',
    tint: '#f3e6f9',
    shortCode: baseLabel.slice(0, 3).toUpperCase() || 'URL',
  };
}
