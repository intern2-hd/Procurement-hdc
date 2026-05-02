"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PRService } from "@/middleware/services/procurement/PRService";
import { MRService } from "@/middleware/services/procurement/MRService";
import { CheckCircle2, Circle, Loader2, Download } from "lucide-react";
import { cn } from "@/lib/utils";

const Node = ({
  done,
  label,
  subtext,
  date,
  path,
  isBranch = false,
  onDownload,
  mrId,
}: any) => (
  <div
    className={cn(
      "flex flex-col items-center flex-1 relative z-10",
      isBranch ? "min-w-[130px]" : "",
    )}
  >
    <div className="group relative">
      <div
        onClick={() => path && window.open(path, "_blank")}
        className={cn(
          "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all bg-background",
          done
            ? "border-green-500 bg-green-500 text-primary-foreground"
            : "border-muted text-muted-foreground",
        )}
      >
        {done ? (
          <CheckCircle2 className="w-4 h-4" />
        ) : (
          <Circle className="w-4 h-4" />
        )}
      </div>

      {label === "PO Released" && done && mrId && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDownload(mrId);
          }}
          className="absolute -right-6 top-0 p-1 bg-primary/10 text-primary rounded-md hover:bg-primary hover:text-primary-foreground transition-colors border border-primary/20"
          title="Download PO"
        >
          <Download className="w-3 h-3" />
        </button>
      )}
    </div>

    <div className="mt-2 text-center">
      <p
        className={cn(
          "text-[9px] font-black uppercase tracking-tight",
          done ? "text-green-600 dark:text-green-400" : "text-muted-foreground",
        )}
      >
        {label}
      </p>
      <p className="text-[10px] font-bold text-foreground whitespace-normal break-words leading-tight px-1">
        {subtext}
      </p>
      {done && date && (
        <p className="text-[8px] font-medium text-muted-foreground italic">
          {date}
        </p>
      )}
    </div>
  </div>
);

export function PRLifecycleDialog({ prId, open, onOpenChange }: any) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (open && prId) {
      setLoading(true);
      PRService.tracePRLifecycle(prId)
        .then(setData)
        .finally(() => setLoading(false));
    }
  }, [open, prId]);

  const handlePODownload = async (mrId: number) => {
    try {
      const response: any = await MRService.getPODownload(mrId);
      if (response.po_download_link) {
        window.open(response.po_download_link, "_blank");
      }
    } catch (err) {
      console.error("PO Download Error: ", err);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] lg:max-w-7xl max-h-[90vh] overflow-y-auto bg-background border-border">
        <DialogHeader>
          <DialogTitle className="font-black text-xl text-foreground">
            PR #{prId} Traceability
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="p-20 flex justify-center">
            <Loader2 className="animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-12 py-8">
            {data?.timeline.map((item: any, idx: number) => (
              <div
                key={idx}
                className="bg-card border border-border rounded-2xl p-8 shadow-sm"
              >
                {/* Header with PO Status */}
                <div className="mb-10 flex justify-between items-center border-b pb-4 border-border">
                  <div>
                    <h3 className="text-lg font-black text-card-foreground">
                      {item.sku}
                    </h3>
                    <p className="text-[10px] text-muted-foreground font-bold uppercase">
                      {item.product_name}
                    </p>
                  </div>
                  <div className="flex gap-4">
                    <div className="bg-secondary text-secondary-foreground px-3 py-1 rounded text-[10px] font-black">
                      QTY: {item.qty}
                    </div>
                    {/* Dynamic PO Status */}
                    <div
                      className={cn(
                        "px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest border",
                        item.mr.is_open
                          ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                          : "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
                      )}
                    >
                      {item.mr.is_open ? "Status: Open" : "Status: Closed"}
                    </div>
                  </div>
                </div>

                <div className="relative flex items-start">
                  {/* The Background Connector Line */}
                  <div className="absolute top-[12px] left-0 w-[80%] h-[1.5px] bg-border -z-0" />

                  <Node
                    label="RFQ"
                    done={!!item.rfq_id}
                    subtext={item.rfq_id}
                    date={item.rfq_date}
                    path={`/procurement/rfqs/${item.rfq_id}`}
                  />
                  <Node
                    label="PO Raised"
                    done={!!item.mr.id}
                    subtext={item.mr.id}
                    date={item.mr.date}
                    path={`/procurement/mrs/${item.mr.id}`}
                  />

                  {item.mr.advance_status && (
                    <Node
                      label="Advance"
                      done={item.mr.advance_status === "Paid"}
                      subtext={item.mr.advance_status}
                      date={item.mr.advance_date}
                    />
                  )}

                  <Node
                    label="PO Released"
                    done={item.mr.is_released}
                    subtext={item.mr.po_number}
                    date={item.mr.po_date}
                    path={`/procurement/po-processing/${item.mr.po_number}`}
                    onDownload={handlePODownload}
                    mrId={item.mr.id}
                  />

                  {/* L-Shape Branching Logic */}
                  <div className="flex-1 flex flex-col gap-12 relative">
                    {item.branches.map((branch: any, bIdx: number) => (
                      <div key={bIdx} className="relative flex items-start pl-16">
                        {/* Vertical Branch Link */}
                        {bIdx > 0 && (
                          <div className="absolute -top-12 left-0 w-[1.5px] h-[calc(100%+3rem)] bg-border" />
                        )}
                        {/* Horizontal Branch Connector */}
                        <div className="absolute top-[12px] left-0 w-16 h-[1.5px] bg-border" />
                        <div className="absolute top-[12px] left-16 w-full h-[1.5px] bg-border" />

                        <Node
                          label="Received"
                          done={true}
                          subtext={`${branch.ge_no}${
                            branch.received_qty != null
                              ? ` (${branch.received_qty})`
                              : ""
                          }`}
                          date={branch.ge_date}
                          path={`/procurement/process/${branch.ge_id}`}
                          isBranch
                        />
                        <Node
                          label="GRN"
                          done={!!branch.grn}
                          subtext={branch.grn}
                          date={branch.grn_date}
                          path={`/procurement/process/${branch.ge_id}`}
                          isBranch
                        />
                        <Node
                          label="Booked"
                          done={!!branch.pb}
                          subtext={branch.pb}
                          date={branch.pb_date}
                          path={`/procurement/process/${branch.ge_id}`}
                          isBranch
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
