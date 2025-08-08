'use client';
import { InvoiceService } from "@/middleware/services/procurement/InvoiceService";
import React, { useRef, useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-mobile';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Loader2, Download, ZoomIn, ZoomOut, RotateCw, AlertCircle, CheckCircle2, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

type InvoiceImageDialogProps = {
  open: boolean;
  onClose: () => void;
  poId: number;
  invoiceId: string;
  initialStatus: string;
  onStatusChange: () => void;
};

type StatusKey = keyof typeof statusConfig;
const statusConfig = {
  pending: { label: 'Pending', color: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  approved: { label: 'Approved', color: 'bg-green-100 text-green-800 border-green-200' },
  rejected: { label: 'Rejected', color: 'bg-red-100 text-red-800 border-red-200' },
  out_for_shipping: { label: 'Out for Shipping', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  shipped: { label: 'Shipped', color: 'bg-purple-100 text-purple-800 border-purple-200' },
};

const InvoiceImageDialog: React.FC<InvoiceImageDialogProps> = ({
  open,
  onClose,
  poId,
  invoiceId,
  initialStatus,
  onStatusChange,
}) => {
  const imageUrlRef = useRef<string | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileType, setFileType] = useState<'image' | null>(null);
  const [status, setStatus] = useState<string>(initialStatus);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    setHasUnsavedChanges(status !== initialStatus);
  }, [status, initialStatus]);

  useEffect(() => {
    if (open) {
      setStatus(initialStatus);
      setZoom(0.75);
      setRotation(0);
      setError(null);
      setSaveSuccess(false);
      setHasUnsavedChanges(false);
    }
  }, [open, initialStatus]);

  const fetchFile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("access_token"); // adjust key if different

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/procurement/invoice/purchase-order/${poId}/invoices/${invoiceId}/preview`,
        {
          method: "GET",
          headers: {
            Authorization: token ? `Bearer ${token}` : "",
          },
        }
      );

      if (!response.ok) {
        throw new Error("Failed to fetch invoice file");
      }

      const blob = await response.blob();
      console.log("BLOB: ", blob)
      // if (!blob.type.startsWith("image/")) {
      //   throw new Error("Only image files are supported.");
      // }

      const url = URL.createObjectURL(blob);

      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
      }

      imageUrlRef.current = url;
      setFileUrl(url);
      setFileType("image");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load invoice file");
    } finally {
      setLoading(false);
    }
  }, [poId, invoiceId]);

  useEffect(() => {
    if (!open) return;
    fetchFile();
    return () => {
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
      }
    };
  }, [open, fetchFile]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSaveSuccess(false);
    try {
      await InvoiceService.patchInvoiceStatus(poId, Number(invoiceId), status);

      setSaveSuccess(true);
      setHasUnsavedChanges(false);
      onStatusChange();

      setTimeout(() => onClose(), 1500);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save status';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = () => {
    if (fileUrl) {
      const link = document.createElement('a');
      link.href = fileUrl;
      link.download = `invoice-${invoiceId}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleClose = () => {
    if (hasUnsavedChanges) {
      if (window.confirm('You have unsaved changes. Are you sure you want to close?')) onClose();
    } else onClose();
  };

  const getStatusBadge = (statusValue: string) => {
    const config = statusConfig[statusValue as StatusKey];
    return config ? (
      <Badge variant="outline" className={config.color}>
        {config.label}
      </Badge>
    ) : null;
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        className="!fixed !inset-0 !w-screen !h-screen !max-w-none !max-h-none !border-0 !bg-transparent !shadow-none !p-0 !m-0 !transform-none !translate-x-0 !translate-y-0 flex flex-col"
      >
        {/* Top Controls */}
        <div className="fixed top-0 left-0 right-0 z-50 bg-background/95 dark:bg-background/90 backdrop-blur-sm border-b shadow-sm">
          <div className="relative flex flex-col sm:flex-row justify-between items-start sm:items-center p-1 sm:p-2 space-y-2 sm:space-y-0">
            <div className="flex items-center space-x-2 sm:space-x-3 flex-wrap">
              <DialogTitle className="text-base sm:text-lg font-semibold">
                {poId} • Invoice #{invoiceId}
              </DialogTitle>
              {getStatusBadge(status)}
              {hasUnsavedChanges && (
                <Badge
                  variant="outline"
                  className="bg-blue-50 text-blue-700 border-blue-200 text-xs"
                >
                  Unsaved Changes
                </Badge>
              )}
            </div>
            {!isMobile && (
              <div className="absolute left-1/2 transform -translate-x-1/2 top-1/2 -translate-y-1/2">
                <div className="flex justify-center items-center space-x-1 w-[100px]">
                  <Button variant="outline" size="icon" onClick={() => setZoom(Math.max(0.5, zoom - 0.25))} disabled={zoom <= 0.5} className="h-6 w-6 p-1">
                    <ZoomOut className="h-3 w-3" />
                  </Button>
                  <span className="text-xs text-muted-foreground w-[40px] text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <Button variant="outline" size="icon" onClick={() => setZoom(Math.min(3, zoom + 0.25))} disabled={zoom >= 3} className="h-6 w-6 p-1">
                    <ZoomIn className="h-3 w-3" />
                  </Button>
                  <Button variant="outline" size="icon" onClick={() => setRotation((rotation + 90) % 360)} className="h-6 w-6 p-1">
                    <RotateCw className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            )}
            <div className="flex items-center space-x-2 w-full sm:w-auto">
              <Button variant="outline" size="sm" onClick={handleDownload} className="flex-shrink-0">
                <Download className="h-4 w-4 mr-1 sm:mr-2" />
                <span className="hidden sm:inline">Download</span>
              </Button>
              <div className="relative flex-1 sm:flex-none">
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger className="w-full sm:w-[130px]">
                    <SelectValue placeholder="Select Status" />
                  </SelectTrigger>
                  <SelectContent className="z-[60]">
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    <SelectItem value="out_for_shipping">Out for Shipping</SelectItem>
                    <SelectItem value="shipped">Shipped</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex space-x-2 w-full sm:w-auto order-1 sm:order-2">
                <Button variant="outline" onClick={handleClose} className="flex-1 sm:flex-none">
                  {hasUnsavedChanges ? 'Cancel' : 'Close'}
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={saving || !hasUnsavedChanges}
                  className="min-w-[80px] flex-1 sm:flex-none"
                >
                  {saving ? (
                    <>
                      <Loader2 className="animate-spin w-4 h-4 mr-2" />
                      Saving...
                    </>
                  ) : (
                    'Save'
                  )}
                </Button>
              </div>
            </div>
          </div>

          {saveSuccess && (
            <div className="mx-3 sm:mx-4 mb-2">
              <Alert className="border-green-200 bg-green-50 dark:bg-green-900 dark:border-green-700">
                <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-300" />
                <AlertDescription className="text-green-800 dark:text-green-100">
                  Status updated successfully! Closing dialog...
                </AlertDescription>
              </Alert>
            </div>
          )}

          {error && (
            <div className="mx-3 sm:mx-4 mb-2">
              <Alert className="border-red-200 bg-red-50 dark:bg-red-900 dark:border-red-700">
                <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-300" />
                <AlertDescription className="text-red-800 dark:text-red-100 flex items-center justify-between">
                  <span className="flex-1 mr-2">{error}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setError(null)}
                    className="h-6 w-6 p-0 hover:bg-red-100 dark:hover:bg-red-800 flex-shrink-0"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          )}
        </div>

        {/* Main Image Display */}
        <div className="fixed inset-0 pt-[120px] sm:pt-[100px] pb-[80px] sm:pb-[70px] bg-muted/50 dark:bg-muted/60 backdrop-blur-sm">
          <div className="w-full h-full flex items-center justify-center p-2 sm:p-4 overflow-hidden">
            {loading ? (
              <div className="flex flex-col justify-center items-center space-y-3 bg-muted/60 dark:bg-muted/80 backdrop-blur-sm rounded-lg p-6">
                <Loader2 className="animate-spin w-8 h-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Loading invoice file...</p>
              </div>
            ) : error && !fileUrl ? (
              <div className="flex flex-col justify-center items-center space-y-3 bg-muted/60 dark:bg-muted/80 backdrop-blur-sm rounded-lg p-6">
                <AlertCircle className="w-12 h-12 text-destructive dark:text-red-400" />
                <p className="text-destructive dark:text-red-300 text-center">Failed to load invoice file</p>
                <Button variant="outline" size="sm" onClick={fetchFile}>
                  Retry
                </Button>
              </div>
            ) : fileUrl && fileType === 'image' ? (
              <div className="w-full h-[90vh] flex items-center justify-center">
                <Image
                  src={fileUrl}
                  alt={`Invoice ${invoiceId}`}
                  fill
                  style={{
                    objectFit: 'contain',
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transformOrigin: 'center',
                  }}
                />
              </div>
            ) : (
              <div className="flex flex-col justify-center items-center space-y-3 bg-muted/60 dark:bg-muted/80 backdrop-blur-sm rounded-lg p-6">
                <AlertCircle className="w-12 h-12 text-muted-foreground" />
                <p className="text-muted-foreground">No file available</p>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default InvoiceImageDialog;
