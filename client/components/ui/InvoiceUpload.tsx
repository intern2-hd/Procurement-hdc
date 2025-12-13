'use client'

import React, { useRef, useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import imageCompression from 'browser-image-compression'

interface InvoiceUploadProps {
  onUpload: (files: File,isChallan:boolean,gateEntryId:number) => void
  open: boolean
  setOpen: (value: boolean) => void
  gateEntryId: number
}

export const InvoiceDialog: React.FC<InvoiceUploadProps> = ({
  onUpload,
  open,
  setOpen,
  gateEntryId,
}) => {
  const [files, setFiles] = useState<File | null>(null)
  const [showCamera, setShowCamera] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const [isChallan, setIsChallan] = useState(false);


  // Compression helper
  const compressFile = async (file: File): Promise<File> => {
    if (file.type === 'application/pdf') return file // skip PDFs

    const options = {
      maxSizeMB: 1,
      maxWidthOrHeight: 1600,
      useWebWorker: true,
      fileType: 'image/jpeg',
    }

    try {
      const compressed = await imageCompression(file, options)
      return new File([compressed], file.name.replace(/\.\w+$/, '.jpg'), {
        type: 'image/jpeg',
      })
    } catch (err) {
      console.error('Compression failed for', file.name, err)
      return file // fallback
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (!selectedFile) return

    if (!/\.(pdf|jpg|jpeg|png|gif)$/i.test(selectedFile.name)) {
      toast.error('Only PDF, JPG, JPEG, PNG, or GIF files are allowed.')
      return
    }

    const finalFile = await compressFile(selectedFile)
    setFiles(finalFile)
  }

  const handleUpload = () => {

    console.log(">>> isChallan BEFORE UPLOAD =", isChallan);   // 👈 DEBUG HERE
  console.log(">>> FILE =", files);

    if (!files) {
      toast.error('Please select a file first.')
      return
    }

    onUpload(files,isChallan,gateEntryId)
    toast.success(`Invoice "${files.name}" uploaded successfully.`)
    setFiles(null)
    setIsChallan(false);
    setOpen(false)
  }

  // --- CAMERA LOGIC ---
  useEffect(() => {
    if (showCamera) {
      navigator.mediaDevices.getUserMedia({ video: true })
        .then(stream => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream
          }
        })
        .catch(err => {
          console.error('Webcam error:', err)
          toast.error('Could not access webcam. Please allow permission.')
          setShowCamera(false)
        })
    } else {
      stopCamera()
    }
  }, [showCamera])

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream
      stream.getTracks().forEach(track => track.stop())
      videoRef.current.srcObject = null
    }
    setShowCamera(false)
  }

  const capturePhoto = () => {
    if (!videoRef.current) return
    const canvas = document.createElement('canvas')
    canvas.width = videoRef.current.videoWidth
    canvas.height = videoRef.current.videoHeight
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0)
      canvas.toBlob(async blob => {
        if (blob) {
          const rawFile = new File([blob], `invoice-${Date.now()}.jpg`, { type: 'image/jpeg' })
          const compressedFile = await compressFile(rawFile)
          setFiles(compressedFile)
          stopCamera()
        }
      }, 'image/jpeg', 0.95)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload Invoice (PDF or Image)</DialogTitle>
        </DialogHeader>

        {/* File Upload */}
        <div className="flex flex-col gap-4 py-4">
          <Label htmlFor="invoiceFile">Choose an invoice file</Label>
          <label className="flex items-center space-x-2 mt-2">
    <input
        type="checkbox"
        checked={isChallan}
        
        onChange={(e) => {
    console.log("CHECKBOX changed:", e.target.checked); // 👈 DEBUG
    setIsChallan(e.target.checked);
  }}
    />
    <span>Is this a Challan?</span>
</label>
          <Input
            id="invoiceFile"
            type="file"
            accept=".pdf, .jpg, .jpeg, .png, .gif"
            onChange={handleFileChange}
          />
          {files && (
            <p className="text-sm text-muted-foreground">
              Selected: {files.name}
            </p>
          )}
        </div>

        {/* Camera Option */}
        {!showCamera && (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => setShowCamera(true)}
          >
            Take Photo Instead
          </Button>
        )}

        {/* Webcam Modal inside dialog */}
        {showCamera && (
          <div className="flex flex-col gap-2">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full h-64 bg-black rounded-md object-cover"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={stopCamera}>
                Cancel
              </Button>
              <Button onClick={capturePhoto}>
                Capture
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setFiles(null)}>
            Clear
          </Button>
          <Button onClick={handleUpload} disabled={!files}>
            Upload Invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
