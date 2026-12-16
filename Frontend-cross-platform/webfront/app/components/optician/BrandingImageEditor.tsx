"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";

type BrandingImageType = "logo" | "cover";
type ImageFilter = "original" | "bright" | "warm" | "mono";

const IMAGE_FILTERS: { id: ImageFilter; label: string; css: string }[] = [
  { id: "original", label: "Original", css: "none" },
  { id: "bright", label: "Lumineux", css: "brightness(1.08) contrast(1.04)" },
  { id: "warm", label: "Chaleureux", css: "sepia(0.22) saturate(1.12)" },
  { id: "mono", label: "Noir et blanc", css: "grayscale(1)" },
];

function drawCrop(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  type: BrandingImageType,
  zoom: number,
  horizontal: number,
  vertical: number,
  filter: ImageFilter,
): boolean {
  const context = canvas.getContext("2d");
  if (!context) return false;

  const targetAspect = canvas.width / canvas.height;
  const sourceAspect = image.naturalWidth / image.naturalHeight;
  let cropWidth = image.naturalWidth;
  let cropHeight = image.naturalHeight;

  if (sourceAspect > targetAspect) {
    cropWidth = cropHeight * targetAspect;
  } else {
    cropHeight = cropWidth / targetAspect;
  }

  cropWidth /= zoom;
  cropHeight /= zoom;
  const sourceX = (image.naturalWidth - cropWidth) * horizontal / 100;
  const sourceY = (image.naturalHeight - cropHeight) * vertical / 100;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.filter = IMAGE_FILTERS.find((item) => item.id === filter)?.css ?? "none";
  context.drawImage(
    image,
    sourceX,
    sourceY,
    cropWidth,
    cropHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  context.filter = "none";

  if (type === "cover") {
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#f4efe5";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = "source-over";
  }
  return true;
}

export default function BrandingImageEditor({
  type,
  file,
  onCancel,
  onApply,
}: {
  type: BrandingImageType;
  file: File;
  onCancel: () => void;
  onApply: (file: File) => Promise<void>;
}) {
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(50);
  const [filter, setFilter] = useState<ImageFilter>("original");
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const sourceUrl = URL.createObjectURL(file);
    const sourceImage = new Image();
    sourceImage.onload = () => setImage(sourceImage);
    sourceImage.onerror = () => setError("Cette image ne peut pas être ouverte. Essayez un autre fichier.");
    sourceImage.src = sourceUrl;
    return () => {
      sourceImage.onload = null;
      sourceImage.onerror = null;
      URL.revokeObjectURL(sourceUrl);
    };
  }, [file]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !image) return;
    if (!drawCrop(canvas, image, type, zoom, horizontal, vertical, filter)) {
      console.error("Impossible de préparer l’aperçu de l’image.");
    }
  }, [filter, horizontal, image, type, vertical, zoom]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  async function applyImage() {
    if (!image || !previewRef.current) {
      setError("L’image n’est pas encore prête. Réessayez dans un instant.");
      return;
    }

    setApplying(true);
    setError("");
    try {
      const output = document.createElement("canvas");
      output.width = type === "logo" ? 1024 : 1600;
      output.height = type === "logo" ? 1024 : 500;
      if (!drawCrop(output, image, type, zoom, horizontal, vertical, filter)) {
        throw new Error("Impossible de préparer l’image modifiée.");
      }
      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob(
          (result) => result
            ? resolve(result)
            : reject(new Error("L’image modifiée n’a pas pu être créée.")),
          "image/webp",
          0.9,
        );
      });
      const extension = blob.type === "image/webp" ? "webp" : "png";
      const filename = file.name.replace(/\.[^.]+$/, "") || "image-boutique";
      await onApply(new File([blob], `${filename}.${extension}`, {
        type: blob.type || "image/png",
        lastModified: Date.now(),
      }));
      onCancel();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "L’image n’a pas pu être enregistrée.");
    } finally {
      setApplying(false);
    }
  }

  const canvasWidth = type === "logo" ? 512 : 960;
  const canvasHeight = type === "logo" ? 512 : 300;

  return (
    <div
      data-lenis-prevent
      className="fixed inset-0 z-[120] grid place-items-center overflow-y-auto overscroll-contain bg-black/60 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !applying) onCancel();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="branding-editor-title"
        data-lenis-prevent
        className="my-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-lunetty-line bg-lunetty-surface p-5 text-lunetty-ink shadow-2xl sm:p-7"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-lunetty-gold-dark">Ajuster l’image</p>
            <h2 id="branding-editor-title" className="mt-1 font-serif text-2xl font-semibold">
              Modifier {type === "logo" ? "le logo" : "l’illustration"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-lunetty-muted">
              Cadrez l’image et choisissez un filtre. L’aperçu montre le résultat final.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={applying}
            aria-label="Fermer l’éditeur d’image"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-lunetty-line disabled:opacity-50"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>

        <div className={`mt-5 overflow-hidden rounded-xl border border-lunetty-line bg-[#f4efe5] ${type === "logo" ? "mx-auto aspect-square w-full max-w-[360px]" : "aspect-[16/5] w-full"}`}>
          <canvas
            ref={previewRef}
            width={canvasWidth}
            height={canvasHeight}
            aria-label={`Aperçu du ${type === "logo" ? "logo" : "illustration"} modifié`}
            className="h-full w-full"
          />
        </div>

        <div className="mt-5">
          <p className="text-sm font-semibold">Filtre</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {IMAGE_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium ${filter === item.id ? "border-lunetty-gold bg-lunetty-gold/15" : "border-lunetty-line"}`}
              >
                {filter === item.id && <Check aria-hidden="true" className="h-4 w-4" />}
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <label className="text-sm font-medium">
            Zoom : {zoom.toFixed(1)}×
            <input
              type="range"
              min="1"
              max="3"
              step="0.1"
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="mt-2 block w-full accent-lunetty-gold-dark"
            />
          </label>
          <label className="text-sm font-medium">
            Cadrage horizontal
            <input
              type="range"
              min="0"
              max="100"
              value={horizontal}
              onChange={(event) => setHorizontal(Number(event.target.value))}
              className="mt-2 block w-full accent-lunetty-gold-dark"
            />
          </label>
          <label className="text-sm font-medium">
            Cadrage vertical
            <input
              type="range"
              min="0"
              max="100"
              value={vertical}
              onChange={(event) => setVertical(Number(event.target.value))}
              className="mt-2 block w-full accent-lunetty-gold-dark"
            />
          </label>
        </div>

        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

        <footer className="mt-6 flex flex-wrap justify-end gap-3 border-t border-lunetty-line pt-5">
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setHorizontal(50);
              setVertical(50);
              setFilter("original");
            }}
            disabled={applying}
            className="mr-auto min-h-11 rounded-full px-4 text-sm font-semibold text-lunetty-muted disabled:opacity-50"
          >
            Réinitialiser
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={applying}
            className="min-h-11 rounded-full border border-lunetty-line px-5 text-sm font-semibold disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => void applyImage()}
            disabled={!image || applying}
            className="min-h-11 rounded-full bg-lunetty-ink px-5 text-sm font-semibold text-white disabled:opacity-50 dark:bg-lunetty-gold dark:text-lunetty-ink"
          >
            {applying ? "Application…" : "Utiliser cette image"}
          </button>
        </footer>
      </section>
    </div>
  );
}
