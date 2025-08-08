// UploadFileDialog.tsx
'use client'

import React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'

interface UploadFileDialogProps {
  onUpload: (file: File) => void
  open: boolean
  setOpen: (value: boolean) => void
}

export const UploadFileDialog: React.FC<UploadFileDialogProps> = ({ onUpload, open, setOpen }) => {
  const [file, setFile] = React.useState<File | null>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (selectedFile && !/\.(csv|xls|xlsx)$/i.test(selectedFile.name)) {
      toast.error('Only CSV or Excel files are allowed.')
      return
    }
    setFile(selectedFile || null)
  }

  const handleUpload = () => {
    if (!file) {
      toast.error('Please select a file first.')
      return
    }
    onUpload(file)
    toast.success(`File "${file.name}" uploaded.`)
    setFile(null)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload Excel or CSV File</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 py-4">
          <Label htmlFor="file">Choose a file</Label>
          <Input
            id="file"
            type="file"
            accept=".csv, .xls, .xlsx"
            onChange={handleFileChange}
          />
          {file && <p className="text-sm text-muted-foreground">Selected: {file.name}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setFile(null)}>
            Clear
          </Button>
          <Button onClick={handleUpload} disabled={!file}>
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
