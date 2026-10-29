'use client'

import React, { useRef, useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import imageCompression from 'browser-image-compression'
import {
  Truck,
  AlertTriangle,
  Info,
  CheckCircle2,
  DollarSign,
  Receipt,
  Camera,
  X,
} from 'lucide-react'

export interface LogisticDetails {
  cost_bearer?: 'VENDOR' | 'COMPANY' | 'SPLIT' | string | null
  vendor_percentage?: number | null
  company_percentage?: number | null
  mode_of_transport?: string | null
}

interface InvoiceUploadProps {
  onUpload: (
    files: File,
    isChallan: boolean,
    gateEntryId: number,
    extraCharges?: number | null,
    extraChargesRemarks?: string | null
  ) => void
  open: boolean
  setOpen: (value: boolean) => void
  gateEntryId: number
  gateEntryNo?: string | null
  poNumber?: string | null
  logisticDetails?: LogisticDetails | null
}

export const InvoiceDialog: React.FC<InvoiceUploadProps> = ({
  onUpload,
  open,
  setOpen,
  gateEntryId,
  gateEntryNo,
  poNumber,
  logisticDetails,
}) => {
  const [files, setFiles] = useState<File | null>(null)
  const [showCamera, setShowCamera] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const [isChallan, setIsChallan] = useState(false)

  // Extra charges state
  const [hasExtraCharges, setHasExtraCharges] = useState(false)
  const [extraCharges, setExtraCharges] = useState<string>('')
  const [extraChargesRemarks, setExtraChargesRemarks] = useState<string>('')

  // Normalized logistic values
  const costBearer = logisticDetails?.cost_bearer
    ? String(logisticDetails.cost_bearer).trim().toUpperCase()
    : null
  const companyPct = Number(logisticDetails?.company_percentage || 0)
  const vendorPct = Number(logisticDetails?.vendor_percentage || 0)
  const modeOfTransport = logisticDetails?.mode_of_transport || null

  const numExtraCharges = parseFloat(extraCharges) || 0
  const calculatedCompanyShare = (numExtraCharges * companyPct) / 100
  const calculatedVendorShare = (numExtraCharges * vendorPct) / 100

  // Reset state when dialog opens / closes
  useEffect(() => {
    if (!open) {
      setFiles(null)
      setIsChallan(false)
      setShowCamera(false)
      setHasExtraCharges(false)
      setExtraCharges('')
      setExtraChargesRemarks('')
    } else {
      // By default if COMPANY or SPLIT, suggest extra charges could apply if user checks it
      if (costBearer === 'COMPANY' || costBearer === 'SPLIT') {
        setHasExtraCharges(false) // Give user control via checkbox
      } else {
        setHasExtraCharges(false)
      }
    }
  }, [open, costBearer])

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
    if (!files) {
      toast.error('Please select a file first.')
      return
    }

    const finalExtraCharges =
      hasExtraCharges && numExtraCharges > 0 ? numExtraCharges : null
    const finalRemarks =
      hasExtraCharges && extraChargesRemarks.trim()
        ? extraChargesRemarks.trim()
        : null

    onUpload(
      files,
      isChallan,
      gateEntryId,
      finalExtraCharges,
      finalRemarks
    )

    toast.success(`Invoice "${files.name}" uploaded successfully.`)
    setFiles(null)
    setIsChallan(false)
    setHasExtraCharges(false)
    setExtraCharges('')
    setExtraChargesRemarks('')
    setOpen(false)
  }

  // --- CAMERA LOGIC ---
  useEffect(() => {
    if (showCamera) {
      navigator.mediaDevices
        .getUserMedia({ video: true })
        .then((stream) => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream
          }
        })
        .catch((err) => {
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
      stream.getTracks().forEach((track) => track.stop())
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
      canvas.toBlob(
        async (blob) => {
          if (blob) {
            const rawFile = new File(
              [blob],
              `invoice-${Date.now()}.jpg`,
              { type: 'image/jpeg' }
            )
            const compressedFile = await compressFile(rawFile)
            setFiles(compressedFile)
            stopCamera()
          }
        },
        'image/jpeg',
        0.95
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-purple-600" />
            <span>Upload Invoice / Challan</span>
          </DialogTitle>
          {poNumber && (
            <p className="text-xs text-muted-foreground">
              PO: <span className="font-semibold text-foreground">{poNumber}</span>
              {gateEntryNo && (
                <> • Gate Entry: <span className="font-semibold text-foreground">{gateEntryNo}</span></>
              )}
            </p>
          )}
        </DialogHeader>

        {/* --- FILE PICKER & CHALLAN FLAG --- */}
        <div className="flex flex-col gap-3 py-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="invoiceFile" className="text-sm font-medium">
              Choose an invoice file
            </Label>
            <label className="flex items-center space-x-2 text-xs font-medium cursor-pointer bg-muted/50 px-2 py-1 rounded border">
              <input
                type="checkbox"
                checked={isChallan}
                className="rounded border-gray-300 text-purple-600 focus:ring-purple-500"
                onChange={(e) => setIsChallan(e.target.checked)}
              />
              <span>Is this a Challan?</span>
            </label>
          </div>

          <Input
            id="invoiceFile"
            type="file"
            accept=".pdf, .jpg, .jpeg, .png, .gif"
            onChange={handleFileChange}
          />
          {files && (
            <p className="text-xs text-green-600 dark:text-green-400 font-medium truncate">
              ✓ Selected: {files.name} ({(files.size / 1024).toFixed(1)} KB)
            </p>
          )}
        </div>

        {/* Camera Option */}
        {!showCamera && (
          <Button
            variant="outline"
            size="sm"
            className="w-full flex items-center justify-center gap-2 text-xs"
            onClick={() => setShowCamera(true)}
          >
            <Camera className="w-4 h-4" />
            Take Photo Instead
          </Button>
        )}

        {/* Webcam Modal inside dialog */}
        {showCamera && (
          <div className="flex flex-col gap-2 p-2 border rounded-lg bg-zinc-900">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full h-56 bg-black rounded-md object-cover"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={stopCamera}>
                Cancel
              </Button>
              <Button size="sm" onClick={capturePhoto}>
                Capture
              </Button>
            </div>
          </div>
        )}

        {/* --- LOGISTIC DETAILS & EXTRA CHARGES SECTION --- */}
        <div className="mt-2 pt-3 border-t">
          {/* CASE 1: Logistic Details NOT Mentioned in PO */}
          {!costBearer && (
            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                <div className="text-xs">
                  <span className="font-bold">PO logistic details not added</span>
                  <p className="text-amber-700 dark:text-amber-300 mt-0.5">
                    Logistic terms (cost bearer & transport mode) were not configured in MR for this PO.
                  </p>
                </div>
              </div>

              {/* Exception toggle: Vendor wrote extra charges directly on invoice */}
              <div className="pt-2 border-t border-amber-200 dark:border-amber-900">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasExtraCharges}
                    onChange={(e) => setHasExtraCharges(e.target.checked)}
                    className="rounded text-amber-600 focus:ring-amber-500"
                  />
                  <span>Vendor added extra/addition charges on this invoice? (Exception)</span>
                </label>
              </div>
            </div>
          )}

          {/* CASE 2: Cost Bearer is COMPANY */}
          {costBearer === 'COMPANY' && (
            <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                    PO Logistic Terms
                  </span>
                </div>
                <Badge className="bg-blue-600 hover:bg-blue-600 text-white text-[10px]">
                  Cost Bearer: COMPANY (100%)
                </Badge>
              </div>

              {modeOfTransport && (
                <div className="text-[11px] text-blue-700 dark:text-blue-300">
                  Mode of Transport: <span className="font-semibold">{modeOfTransport}</span>
                </div>
              )}

              {/* Checkbox to handle exception: "not required or not added in this invoice" */}
              <div className="pt-2 border-t border-blue-200 dark:border-blue-900">
                <label className="flex items-center gap-2 text-xs font-semibold text-blue-950 dark:text-blue-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasExtraCharges}
                    onChange={(e) => setHasExtraCharges(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Are extra / addition charges included in this invoice?</span>
                </label>
                {!hasExtraCharges && (
                  <p className="text-[10px] text-muted-foreground ml-5 mt-0.5">
                    (Leave unchecked if this specific invoice has no extra charges)
                  </p>
                )}
              </div>
            </div>
          )}

          {/* CASE 3: Cost Bearer is SPLIT */}
          {costBearer === 'SPLIT' && (
            <div className="p-3 rounded-lg border border-purple-200 dark:border-purple-900 bg-purple-50/60 dark:bg-purple-950/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-purple-600" />
                  <span className="text-xs font-bold text-purple-900 dark:text-purple-200">
                    PO Logistic Terms
                  </span>
                </div>
                <Badge className="bg-purple-600 hover:bg-purple-600 text-white text-[10px]">
                  Cost Bearer: SPLIT
                </Badge>
              </div>

              <div className="flex items-center justify-between text-[11px] text-purple-700 dark:text-purple-300">
                <span>
                  Company: <strong className="font-bold">{companyPct}%</strong> • Vendor:{' '}
                  <strong className="font-bold">{vendorPct}%</strong>
                </span>
                {modeOfTransport && (
                  <span>Mode: <strong className="font-semibold">{modeOfTransport}</strong></span>
                )}
              </div>

              {/* Checkbox to handle exception */}
              <div className="pt-2 border-t border-purple-200 dark:border-purple-900">
                <label className="flex items-center gap-2 text-xs font-semibold text-purple-950 dark:text-purple-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasExtraCharges}
                    onChange={(e) => setHasExtraCharges(e.target.checked)}
                    className="rounded text-purple-600 focus:ring-purple-500"
                  />
                  <span>Are extra / addition charges included in this invoice?</span>
                </label>
                {!hasExtraCharges && (
                  <p className="text-[10px] text-muted-foreground ml-5 mt-0.5">
                    (Leave unchecked if no extra charges apply for this shipment/invoice)
                  </p>
                )}
              </div>
            </div>
          )}

          {/* CASE 4: Cost Bearer is VENDOR */}
          {costBearer === 'VENDOR' && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    PO Logistic Terms
                  </span>
                </div>
                <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px]">
                  Cost Bearer: VENDOR (100%)
                </Badge>
              </div>

              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                Transport & extra charges are 100% borne by the vendor as per agreed terms.
                {modeOfTransport && <> (Mode: <strong>{modeOfTransport}</strong>)</>}
              </p>

              <div className="pt-2 border-t border-emerald-200 dark:border-emerald-900">
                <label className="flex items-center gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasExtraCharges}
                    onChange={(e) => setHasExtraCharges(e.target.checked)}
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Vendor billed extra charges on invoice by mistake / exception?</span>
                </label>
              </div>
            </div>
          )}

          {/* --- EXTRA CHARGES INPUT FIELDS (If toggled ON) --- */}
          {hasExtraCharges && (
            <div className="mt-3 p-3 rounded-lg border bg-zinc-50 dark:bg-zinc-900/50 space-y-3">
              <div>
                <Label htmlFor="extraChargesAmount" className="text-xs font-semibold flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-purple-600" />
                  {costBearer === 'SPLIT' ? 'Total Extra Charges Amount (₹)' : 'Extra Charges Amount (₹)'}
                  <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="extraChargesAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={extraCharges}
                  onChange={(e) => setExtraCharges(e.target.value)}
                  className="mt-1"
                />
              </div>

              {/* DYNAMIC SPLIT / CALCULATION BOX */}
              {costBearer === 'SPLIT' && numExtraCharges > 0 && (
                <div className="p-2.5 rounded-md border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 space-y-1.5">
                  <div className="text-[11px] font-bold text-purple-900 dark:text-purple-200 flex items-center justify-between">
                    <span>Split Cost Calculation:</span>
                    <span>Total: ₹{numExtraCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded bg-white dark:bg-zinc-800 border dark:border-zinc-700">
                      <div className="text-[10px] text-muted-foreground">
                        Company Share ({companyPct}%)
                      </div>
                      <div className="font-bold text-purple-700 dark:text-purple-300 text-sm">
                        ₹{calculatedCompanyShare.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-white dark:bg-zinc-800 border dark:border-zinc-700">
                      <div className="text-[10px] text-muted-foreground">
                        Vendor Share ({vendorPct}%)
                      </div>
                      <div className="font-bold text-gray-700 dark:text-gray-300 text-sm">
                        ₹{calculatedVendorShare.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* COMPANY 100% NOTICE */}
              {costBearer === 'COMPANY' && numExtraCharges > 0 && (
                <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 p-2 rounded border border-blue-200 dark:border-blue-900">
                  Company Liability: <strong>100% (₹{numExtraCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })})</strong>
                </div>
              )}

              <div>
                <Label htmlFor="extraChargesRemarks" className="text-xs font-semibold">
                  Extra Charges Remarks / Reason
                </Label>
                <Textarea
                  id="extraChargesRemarks"
                  rows={2}
                  placeholder="e.g., Courier receipt #, freight charges, unloading or toll fees"
                  value={extraChargesRemarks}
                  onChange={(e) => setExtraChargesRemarks(e.target.value)}
                  className="mt-1 text-xs"
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="mt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFiles(null)
              setHasExtraCharges(false)
              setExtraCharges('')
              setExtraChargesRemarks('')
            }}
          >
            Clear
          </Button>
          <Button
            size="sm"
            onClick={handleUpload}
            disabled={!files}
            className="bg-purple-600 hover:bg-purple-700 text-white"
          >
            Upload Invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
