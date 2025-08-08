'use client';

import { useCallback, useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { UploadCloud, ImageIcon, ArrowLeft } from 'lucide-react';
import type { Invoice } from '@/middleware/models/procurement/Invoice';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useIsMobile } from '@/hooks/use-mobile';
import UploadInvoiceDialog from './invoice-upload-dialog';
import InvoiceImageDialog from './invoice-image-dialog';
import useSearchStore from '@/stores/searchStore';
import { InvoiceService } from '@/middleware/services/procurement/InvoiceService';

export default function InvoiceDetailView({ poId }: { poId: string }) {
  const isMobile = useIsMobile();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = useState<boolean>(false);
  const [imageDialogOpen, setImageDialogOpen] = useState<boolean>(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  const searchTerm = useSearchStore((state) => state.searchTerm);

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await InvoiceService.getAllInvoices(Number(poId));
      setInvoices(data);
    } catch (err: any) {
      console.log(`ERROR: ${err}`)
      if (err?.body?.message === 'No Invoice in Database') {
        setInvoices([]);
      } else {
        console.error('Error fetching invoices:', err);
        setError('Failed to load invoices. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }, [poId]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const getStatusPowerline = (status: string) => {
    const states = [
      { id: 'pending', label: 'Pending', bg: 'bg-yellow-100 dark:bg-yellow-900 text-yellow-800 dark:text-yellow-200' },
      { id: 'approved', label: 'Approved', bg: 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200' },
      { id: 'rejected', label: 'Rejected', bg: 'bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200' },
      { id: 'out_for_shipping', label: 'Out for Shipping', bg: 'bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200' },
      { id: 'shipped', label: 'Shipped', bg: 'bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200' },
    ];

    const active = states.find((s) => s.id === status) || states[0];

    return (
      <div className="flex justify-center items-center text-xs font-medium">
        <span className={`px-2 py-0.5 rounded-full ${active.bg}`}>{active.label}</span>
      </div>
    );
  };

  const openImageDialog = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setImageDialogOpen(true);
  };

  const handleImageDialogClose = () => {
    setImageDialogOpen(false);
    fetchInvoices();
  };

  const filteredInvoices = invoices.filter((invoice) => {
    const term = searchTerm.toLowerCase();
    return (
      invoice.name.toLowerCase().includes(term) ||
      (invoice.created_at?.toLowerCase().includes(term) ?? false)
    );
  });

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => window.history.back()}
            className="rounded-full hover:bg-accent"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="text-lg sm:text-2xl break-all text-foreground">
            Invoices for PO: <span className="font-semibold">{decodeURIComponent(poId)}</span>
          </h2>
        </div>

        <Button onClick={() => setUploadDialogOpen(true)}>
          <UploadCloud className="w-4 h-4 mr-2" />
          Upload
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading invoices...</p>
      ) : error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : filteredInvoices.length === 0 ? (
        <p className="text-sm text-muted-foreground">No invoices match your search.</p>
      ) : (
        <div className="w-full overflow-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-center whitespace-nowrap">Name</TableHead>
                <TableHead className="text-center whitespace-nowrap">Date</TableHead>
                <TableHead className="text-center whitespace-nowrap">Status</TableHead>
                <TableHead className="text-center whitespace-nowrap">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredInvoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell className="text-center">{invoice.name}</TableCell>
                  <TableCell className="text-center">
                    {invoice.created_at?.split('T')[0] ?? 'N/A'}
                  </TableCell>
                  <TableCell className="text-center">
                    {getStatusPowerline(invoice.status)}
                  </TableCell>
                  <TableCell className="text-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openImageDialog(invoice)}
                    >
                      <ImageIcon className="w-4 h-4 mr-1" />
                      {!isMobile && 'Open Invoice'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Upload Dialog */}
      <UploadInvoiceDialog
        open={uploadDialogOpen}
        onCloseAction={() => setUploadDialogOpen(false)}
        poId={poId}
        onUploadSuccessAction={() => {
          fetchInvoices();
          setUploadDialogOpen(false);
        }}
      />

      {/* Image Preview Dialog */}
      {selectedInvoice && (
        <InvoiceImageDialog
          open={imageDialogOpen}
          onClose={handleImageDialogClose}
          poId={selectedInvoice.mr_id}
          invoiceId={String(selectedInvoice.id)}
          initialStatus={selectedInvoice.status}
          onStatusChange={fetchInvoices}
        />
      )}
    </div>
  );
}
