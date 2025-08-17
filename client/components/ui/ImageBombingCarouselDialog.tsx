"use client";

import React, { FC, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  CarouselApi,
} from "@/components/ui/carousel"; 

interface ImageBombingCarouselDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  images: string[];
  initialIndex?: number;
}

const ImageBombingCarouselDialog: FC<ImageBombingCarouselDialogProps> = ({
  open,
  onOpenChange,
  images,
  initialIndex = 0,
}) => {
  const [api, setApi] = useState<CarouselApi>();

  if (images.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl md:max-w-4xl p-0 border-none bg-transparent shadow-none">
        <Carousel setApi={setApi} className="w-full max-w-sm" opts={{ startIndex: initialIndex }}>
          <CarouselContent>
            {images.map((image, index) => (
              <CarouselItem key={index}>
                <div className="flex justify-center items-center h-full">
                  <img
                    src={image}
                    alt={`Full-size image ${index + 1}`}
                    className="max-h-[80vh] w-auto rounded-lg object-contain"
                    onError={(e) => {
                      e.currentTarget.src = "https://placehold.co/800x600/e2e8f0/7b7b7b?text=Image+Not+Found";
                    }}
                  />
                </div>
              </CarouselItem>
            ))}
          </CarouselContent>
          {images.length > 1 && (
            <>
              <CarouselPrevious className="absolute left-4 top-1/2 -translate-y-1/2" />
              <CarouselNext className="absolute right-4 top-1/2 -translate-y-1/2" />
            </>
          )}
        </Carousel>
      </DialogContent>
    </Dialog>
  );
};

export default ImageBombingCarouselDialog;
