'use client'


import React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'

interface InvoiceUploadProps{
    onUpload: (files: File) => void
    open: boolean
    setOpen: (value:boolean) => void
}
export const InvoiceDialog: React.FC<InvoiceUploadProps> = ({
    onUpload,
    open,
    setOpen

})=>{

    const[files,setFiles] = React.useState<File | null>(null)

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>)=>{
        const selectedFile = e.target.files?.[0]

        if(selectedFile && !/\.(pdf|jpg|jpeg|png|gif)$/i.test(selectedFile.name)){
            toast.error('Only PDF, JPG, JPEG, PNG, or GIF files are allowed.')
            return
        }
        setFiles(selectedFile || null)
    }

    const handleUpload = () => {
    if (!files) {
      toast.error('Please select a file first.')
      return
    }

    onUpload(files)
    toast.success(`Invoice "${files.name}" uploaded successfully.`)
    setFiles(null)
    setOpen(false)
  }

    return(
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className='sm:max-w-md'>
                <DialogHeader>
          <DialogTitle>Upload Invoice (PDF or Image)</DialogTitle>
        </DialogHeader>
        <div className='flex flex-col gap-4 py-4'>
            <Label htmlFor='invoiceFile'>Choose an invoice file</Label> 
            <Input
            id="invoiceFile"
            type="file"
            accept=".pdf, .jpg, .jpeg, .png, .gif"
            onChange={handleFileChange}
          />{files && (
            <p className="text-sm text-muted-foreground">
              Selected: {files.name}
            </p>
          )}

        </div>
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