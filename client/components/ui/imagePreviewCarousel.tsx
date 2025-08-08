
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Image from 'next/image';

type ImagePreviewCarouselProps = {
  images: string[];
};

const ImagePreviewCarousel = ({ images }: ImagePreviewCarouselProps) => {
  const [currentIndex, setCurrentIndex] = useState(0);

  if (images.length === 0) return null;

  const prevImage = () => {
    setCurrentIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const nextImage = () => {
    setCurrentIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  return (
    <div className="relative w-full max-w-md mx-auto mt-4">
      <div className="relative w-full h-64 rounded overflow-hidden border border-gray-200">
        <Image
          src={images[currentIndex]}
          alt={`Preview ${currentIndex + 1}`}
          fill
          style={{ objectFit: 'contain' }}
          className="bg-gray-50"
        />
      </div>

      {images.length > 1 && (
        <>
          <Button
            variant="ghost"
            size="icon"
            onClick={prevImage}
            className="absolute top-1/2 left-2 transform -translate-y-1/2 bg-white shadow-md"
          >
            <ChevronLeft className="w-5 h-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={nextImage}
            className="absolute top-1/2 right-2 transform -translate-y-1/2 bg-white shadow-md"
          >
            <ChevronRight className="w-5 h-5" />
          </Button>
        </>
      )}

      {/* Dots */}
      <div className="flex justify-center mt-2 space-x-1">
        {images.map((_, index) => (
          <span
            key={index}
            className={`h-2 w-2 rounded-full ${index === currentIndex ? 'bg-gray-800' : 'bg-gray-300'
              }`}
          />
        ))}
      </div>
    </div>
  );
};

export default ImagePreviewCarousel;
