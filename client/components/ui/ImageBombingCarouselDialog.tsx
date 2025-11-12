"use client";

import React, { FC, useEffect } from "react";
import { X, ChevronLeft, ChevronRight } from "lucide-react";

interface ImageDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  images: string[];
  initialIndex?: number;
}

const ImageBombingCarouselDialog: FC<ImageDrawerProps> = ({
  open,
  onOpenChange,
  images,
  initialIndex = 0
}) => {
  const [index, setIndex] = React.useState(initialIndex);

  useEffect(() => {
    setIndex(initialIndex);
  }, [initialIndex]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
      if (e.key === "ArrowLeft") setIndex(i => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setIndex(i => Math.min(images.length - 1, i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, images.length, onOpenChange]);

  if (!open) return null;
  if (!images || images.length === 0) return null;

  return (
    <div
      className="fixed inset-y-0 right-0 z-50 bg-white dark:bg-gray-900 shadow-2xl flex flex-col transition-transform duration-300"
      style={{ width: "420px", maxWidth: "95vw" }}
    >
      <div className="px-4 py-3 border-b flex items-center justify-between">
        <div className="font-medium text-sm">Image Preview</div>

        <div className="flex items-center gap-2">
          <div className="text-xs text-muted-foreground">
            {index + 1}/{images.length}
          </div>

          <button
            disabled={index === 0}
            className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
            onClick={() => setIndex(i => Math.max(0, i - 1))}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            disabled={index >= images.length - 1}
            className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
            onClick={() => setIndex(i => Math.min(images.length - 1, i + 1))}
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <button
            className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
            onClick={() => onOpenChange(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 flex justify-center items-center">
        <img
          src={images[index]}
          className="max-h-[60vh] object-contain rounded-md shadow"
          onError={(e) => {
            e.currentTarget.src = "https://placehold.co/600x400/e2e8f0/7b7b7b?text=No+Image";
          }}
        />
      </div>

      {images.length > 1 && (
        <div className="p-4 grid grid-cols-6 gap-2 border-t">
          {images.map((src, i) => (
            <button
              key={src + i}
              onClick={() => setIndex(i)}
              className={`w-full h-14 rounded overflow-hidden border ${
                i === index ? "ring-2 ring-primary ring-offset-1" : ""
              }`}
            >
              <img
                src={src}
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.src = "https://placehold.co/100x80/e2e8f0/7b7b7b?text=N/A";
                }}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ImageBombingCarouselDialog;
