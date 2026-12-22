import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { fetchFpoLogoObjectUrl } from '../../api/fpos.js';
import { safeImageSrc } from '../../utils/urlSanitizer.js';

/**
 * Safely fetches authenticated /api/fpos/logos/<key> binaries as a Blob object URL
 * (without putting tokens in URLs) and renders a clean fallback monogram otherwise.
 */
export default function FpoLogoPreview({
  logoUrl = '',
  alt = 'FPO Logo',
  size = 48,
  rounded = 10,
}) {
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    const cleaned = safeImageSrc(logoUrl);
    if (!cleaned && !logoUrl?.startsWith('blob:')) {
      setResolvedUrl('');
      return undefined;
    }

    if (logoUrl.startsWith('blob:')) {
      setResolvedUrl(logoUrl);
      return undefined;
    }

    const controller = new AbortController();
    let createdObjectUrl = '';

    fetchFpoLogoObjectUrl(cleaned, controller.signal)
      .then((objectUrl) => {
        if (controller.signal.aborted) {
          if (objectUrl && objectUrl.startsWith('blob:')) URL.revokeObjectURL(objectUrl);
          return;
        }
        createdObjectUrl = objectUrl;
        setResolvedUrl(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setResolvedUrl('');
        }
      });

    return () => {
      controller.abort();
      if (createdObjectUrl && createdObjectUrl.startsWith('blob:')) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [logoUrl]);

  const boxStyle = {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: `${rounded}px`,
    border: '1px solid #cbd5e1',
    backgroundColor: '#f8fafc',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  };

  if (!resolvedUrl || failed) {
    return (
      <div style={boxStyle} aria-label={alt}>
        <Building2 size={Math.max(16, Math.round(size * 0.45))} color="#94a3b8" />
      </div>
    );
  }

  return (
    <div style={boxStyle}>
      <img
        src={resolvedUrl}
        alt={alt}
        onError={() => setFailed(true)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: 'block',
        }}
      />
    </div>
  );
}
