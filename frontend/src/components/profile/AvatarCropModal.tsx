import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, Check } from 'lucide-react';
import styles from './AvatarCropModal.module.css';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png'] as const;

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_AVATAR_TYPES.includes(file.type as (typeof ALLOWED_AVATAR_TYPES)[number])) {
    return 'Avatar must be a JPEG or PNG image.';
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return 'Avatar image must be 2 MB or smaller.';
  }
  return null;
}

export interface AvatarCropModalProps {
  imageSrc: string;
  mimeType?: string;
  onConfirm: (croppedDataUrl: string) => void;
  onCancel: () => void;
}

const OUTPUT_SIZE = 256;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  imageSrc,
  mimeType = 'image/png',
  onConfirm,
  onCancel,
}) => {
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  const handleApplyCrop = () => {
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;

    const ctx = canvas.getContext?.('2d');
    const img = imgRef.current;

    if (ctx && img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const minSide = Math.min(img.naturalWidth, img.naturalHeight);
      const cropSide = minSide / zoom;
      const maxShiftX = Math.max(0, (img.naturalWidth - cropSide) / 2);
      const maxShiftY = Math.max(0, (img.naturalHeight - cropSide) / 2);

      const sx = Math.max(
        0,
        Math.min(
          img.naturalWidth - cropSide,
          (img.naturalWidth - cropSide) / 2 + (offsetX / 100) * maxShiftX
        )
      );
      const sy = Math.max(
        0,
        Math.min(
          img.naturalHeight - cropSide,
          (img.naturalHeight - cropSide) / 2 + (offsetY / 100) * maxShiftY
        )
      );

      ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      const format = mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      onConfirm(canvas.toDataURL(format, 0.9));
      return;
    }

    // Fallback for environments without 2D canvas rendering (e.g. jsdom tests)
    onConfirm(imageSrc);
  };

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      data-testid="avatar-crop-modal"
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-crop-title"
      >
        <div className={styles.header}>
          <h2 id="avatar-crop-title" className={styles.title}>
            Crop Avatar
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onCancel}
            aria-label="Close crop dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.previewFrame}>
          <img
            ref={imgRef}
            src={imageSrc}
            alt="Avatar crop preview"
            className={styles.previewImage}
            style={{
              transform: `scale(${zoom}) translate(${offsetX * -0.25}%, ${offsetY * -0.25}%)`,
            }}
          />
          <div className={styles.cropRing} aria-hidden="true" />
        </div>

        <div className={styles.controls}>
          <label className={styles.sliderRow} htmlFor="avatar-crop-zoom">
            <span className={styles.sliderLabel}>
              <ZoomIn size={14} aria-hidden="true" />
              Zoom ({zoom.toFixed(1)}x)
            </span>
            <input
              id="avatar-crop-zoom"
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Avatar zoom level"
            />
          </label>

          <label className={styles.sliderRow} htmlFor="avatar-crop-x">
            <span className={styles.sliderLabel}>Horizontal position</span>
            <input
              id="avatar-crop-x"
              type="range"
              min={-100}
              max={100}
              step={1}
              value={offsetX}
              onChange={(e) => setOffsetX(Number(e.target.value))}
              aria-label="Horizontal crop position"
            />
          </label>

          <label className={styles.sliderRow} htmlFor="avatar-crop-y">
            <span className={styles.sliderLabel}>Vertical position</span>
            <input
              id="avatar-crop-y"
              type="range"
              min={-100}
              max={100}
              step={1}
              value={offsetY}
              onChange={(e) => setOffsetY(Number(e.target.value))}
              aria-label="Vertical crop position"
            />
          </label>
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onCancel}
            data-testid="avatar-crop-cancel"
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.confirmBtn}
            onClick={handleApplyCrop}
            data-testid="avatar-crop-confirm"
          >
            <Check size={15} aria-hidden="true" />
            Apply crop
          </button>
        </div>
      </div>
    </div>
  );
};

export default AvatarCropModal;
