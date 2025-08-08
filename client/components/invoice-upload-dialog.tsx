'use client';

import { useState, useCallback, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { UploadCloud, X, AlertCircle, CheckCircle } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import type { FileRejection } from 'react-dropzone';
import ImagePreviewCarousel from '@/components/ui/imagePreviewCarousel';
import { InvoiceService } from '@/middleware/services/procurement/InvoiceService';

interface UploadResponse {
  uploaded_file_ids: string[];
  failed_uploads?: string[];
  error?: string;
  details?: string[];
}

export default function UploadInvoiceDialog({
  open,
  onCloseAction,
  poId,
  onUploadSuccessAction,
}: {
  open: boolean;
  onCloseAction: () => void;
  poId: string;
  onUploadSuccessAction: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'success' | 'error' | 'partial' | null;
    message: string;
    details?: string[];
  }>({ type: null, message: '' });

  useEffect(() => {
    if (!open) {
      setFiles([]);
      setUploadStatus({ type: null, message: '' });
    }
  }, [open]);

  useEffect(() => {
    return () => {
      files.forEach(file => URL.revokeObjectURL(URL.createObjectURL(file)));
    };
  }, [files]);

  const onDrop = useCallback((accepted: File[], rejected: FileRejection[]) => {
    if (rejected.length) {
      const names = rejected.map(f => f.file.name).join(', ');
      setUploadStatus({
        type: 'error',
        message: `Rejected files: ${names}. Only images and PDFs are allowed.`,
      });
    }
    if (accepted.length) {
      setFiles(prev => [...prev, ...accepted]);
      setUploadStatus({ type: null, message: '' });
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': [],
      'application/pdf': ['.pdf'],
    },
    maxSize: 10 * 1024 * 1024,
  });

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async () => {
    if (!files.length) return;
    setLoading(true);
    setUploadStatus({ type: null, message: '' });

    const formData = new FormData();
    files.forEach(file => formData.append('files', file));

    try {
      const data = await InvoiceService.uploadInvoices(Number(poId), formData);
      const uploaded = data.uploaded_files || [];
      const failed = data.failed_uploads || [];

      if (uploaded.length) {
        if (failed.length) {
          setUploadStatus({
            type: 'partial',
            message: `${uploaded.length} uploaded, ${failed.length} failed.`,
            details: failed,
          });
        } else {
          setUploadStatus({
            type: 'success',
            message: `Uploaded ${uploaded.length} file(s) successfully.`,
          });
          setTimeout(() => {
            onUploadSuccessAction();
            setFiles([]);
            onCloseAction();
          }, 1500);
        }
      } else {
        throw new Error(failed.length ? failed.join(', ') : 'No files uploaded.');
      }
    } catch (err: any) {
      setUploadStatus({
        type: 'error',
        message: err?.message || 'Failed to upload files.',
      });
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = () => {
    switch (uploadStatus.type) {
      case 'success':
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-red-500" />;
      case 'partial':
        return <AlertCircle className="w-4 h-4 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getStatusColor = () => {
    switch (uploadStatus.type) {
      case 'success':
        return 'bg-green-100 text-green-800 border border-green-200 dark:bg-green-900 dark:text-green-200 dark:border-green-700';
      case 'error':
        return 'bg-red-100 text-red-800 border border-red-200 dark:bg-red-900 dark:text-red-200 dark:border-red-700';
      case 'partial':
        return 'bg-yellow-100 text-yellow-800 border border-yellow-200 dark:bg-yellow-900 dark:text-yellow-200 dark:border-yellow-700';
      default:
        return '';
    }
  };

  return (
    <Dialog open={open} onOpenChange={onCloseAction}>
      <DialogContent className="sm:max-w-lg space-y-5">
        <DialogHeader>
          <DialogTitle>Upload Invoices</DialogTitle>
        </DialogHeader>

        {uploadStatus.type && (
          <div className={`rounded-md p-3 flex gap-2 items-start ${getStatusColor()}`}>
            {getStatusIcon()}
            <div className="text-sm">
              <p className="font-medium">{uploadStatus.message}</p>
              {uploadStatus.details?.length > 0 && (
                <ul className="mt-1 text-xs space-y-1 list-disc list-inside">
                  {uploadStatus.details.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-lg px-4 py-6 text-center cursor-pointer transition-all 
          ${isDragActive ? 'border-blue-400 bg-blue-50 dark:bg-blue-900' : 'border-muted hover:border-primary'}
          `}
        >
          <input {...getInputProps({ capture: 'environment' })} />
          <UploadCloud className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Drag and drop files here or click to select
          </p>
          <p className="text-xs text-muted-foreground">Images & PDFs, up to 10MB</p>
        </div>

        {files.length > 0 && (
          <div className="space-y-2 max-h-40 overflow-y-auto">
            <p className="text-sm font-medium">Selected files ({files.length}):</p>
            {files.map((file, i) => (
              <div key={i} className="flex justify-between items-center bg-muted px-3 py-2 rounded text-sm">
                <span className="truncate flex-1">{file.name}</span>
                <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => removeFile(i)}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {files.some(file => file.type.startsWith('image/')) && (
          <ImagePreviewCarousel
            images={files
              .filter(file => file.type.startsWith('image/'))
              .map(file => URL.createObjectURL(file))
            }
          />
        )}

        <DialogFooter className="pt-2 gap-2">
          <Button variant="outline" onClick={onCloseAction} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={handleUpload}
            disabled={loading || files.length === 0}
            className="min-w-[100px]"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                Upload ({files.length})
                <UploadCloud className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
