'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, ScanLine } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { formatBRL } from '@/lib/formatters';
import { extractPricesFromOcrText } from '@/lib/shopping-catalog';
import styles from './Mercado.module.css';

function enhanceCanvasForOcr(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const boosted = lum > 140 ? 255 : lum < 95 ? 0 : (lum - 95) * (255 / 45);
    data[i] = boosted;
    data[i + 1] = boosted;
    data[i + 2] = boosted;
  }
  ctx.putImageData(imgData, 0, 0);
}

export function PriceScannerModal({
  open,
  itemName,
  onClose,
  onSelectPrice,
}: {
  open: boolean;
  itemName: string;
  onClose: () => void;
  onSelectPrice: (price: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [detectedPrices, setDetectedPrices] = useState<number[]>([]);
  const [rawText, setRawText] = useState('');
  const [manualPrice, setManualPrice] = useState('');

  function stopCameraTracks() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }

  useEffect(() => {
    if (!open) {
      stopCameraTracks();
      return;
    }

    let cancelled = false;

    async function startCamera() {
      setCameraError(null);
      setDetectedPrices([]);
      setRawText('');
      setManualPrice('');

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Câmera ao vivo indisponível neste navegador (ou exige HTTPS). Use o botão "Tirar foto da etiqueta" abaixo.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setCameraReady(true);
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Não foi possível abrir a câmera ao vivo (em rede local HTTP use "Tirar foto da etiqueta" abaixo).'
          );
        }
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      stopCameraTracks();
    };
  }, [open]);

  async function runOcrOnCanvas(canvas: HTMLCanvasElement) {
    setScanning(true);
    setDetectedPrices([]);
    setRawText('');
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789.,R$ ',
      });
      const { data } = await worker.recognize(canvas);
      await worker.terminate();

      const text = (data.text ?? '').trim();
      setRawText(text);
      const prices = extractPricesFromOcrText(text);
      setDetectedPrices(prices);
      if (prices.length === 1) {
        setManualPrice(prices[0].toFixed(2).replace('.', ','));
      }
    } catch {
      setCameraError('Falha ao ler os números da imagem. Tente aproximar da etiqueta.');
    } finally {
      setScanning(false);
    }
  }

  async function handleCaptureFromVideo() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    // Recorta a faixa central da etiqueta para melhorar precisão e velocidade
    const cropW = Math.round(video.videoWidth * 0.72);
    const cropH = Math.round(video.videoHeight * 0.36);
    const startX = Math.round((video.videoWidth - cropW) / 2);
    const startY = Math.round((video.videoHeight - cropH) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, startX, startY, cropW, cropH, 0, 0, cropW, cropH);
    enhanceCanvasForOcr(ctx, cropW, cropH);
    await runOcrOnCanvas(canvas);
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        enhanceCanvasForOcr(ctx, w, h);
        await runOcrOnCanvas(canvas);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function handleApplyManual(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(manualPrice.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) {
      onSelectPrice(parsed);
      onClose();
    }
  }

  return (
    <Modal open={open} title={`Ler preço — ${itemName}`} onClose={onClose}>
      <div className={styles.scannerBody}>
        {!cameraError && (
          <div className={styles.scannerViewport}>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={styles.scannerVideo}
            />
            <div className={styles.scannerGuide} aria-hidden="true">
              <span>Enquadre o preço aqui</span>
            </div>
          </div>
        )}

        {cameraError && <div className="alert alert-info">{cameraError}</div>}

        <div className={styles.scannerActions}>
          {cameraReady && !cameraError && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleCaptureFromVideo}
              disabled={scanning}
            >
              {scanning ? <Loader2 size={16} className={styles.spinIcon} /> : <ScanLine size={16} />}
              {scanning ? 'Lendo números...' : 'Ler preço da câmera'}
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className={styles.hiddenFileInput}
            onChange={handlePhotoSelected}
          />
          <button
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanning}
          >
            <ImagePlus size={16} />
            Tirar foto / Enviar imagem
          </button>
        </div>

        {detectedPrices.length > 0 && (
          <div className={styles.detectedBox}>
            <span className={styles.detectedLabel}>
              Valores identificados (toque para aplicar):
            </span>
            <div className={styles.detectedChips}>
              {detectedPrices.map((price) => (
                <button
                  key={price}
                  type="button"
                  className="btn btn-positive"
                  onClick={() => {
                    onSelectPrice(price);
                    onClose();
                  }}
                >
                  <Camera size={14} />
                  {formatBRL(price)}
                </button>
              ))}
            </div>
          </div>
        )}

        {rawText && detectedPrices.length === 0 && (
          <div className="alert alert-warning">
            Texto lido: <strong>{rawText}</strong>. Nenhum preço com centavos detectado — tente
            aproximar a etiqueta ou digite abaixo.
          </div>
        )}

        <form onSubmit={handleApplyManual} className={styles.scannerManualForm}>
          <input
            type="text"
            inputMode="decimal"
            className="input"
            placeholder="Ou digite o preço (ex: 12,90)"
            value={manualPrice}
            onChange={(e) => setManualPrice(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            Aplicar
          </button>
        </form>
      </div>
    </Modal>
  );
}
