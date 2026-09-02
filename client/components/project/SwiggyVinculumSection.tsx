"use client";

import React, {
  useEffect,
  useState,
} from "react";

import { toast } from "sonner";

import {
  Card,
  CardContent,
} from "@/components/ui/card";

import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input";

import { Badge } from "@/components/ui/badge";

import { Skeleton } from "@/components/ui/skeleton";

import { SwiggyServices } from "@/middleware/services/project-house/SwiggyServices";

interface Props {
  swiggyFileId: number;
  existingInvoice?: any;
}

const SwiggyVinculumSection: React.FC<Props> = ({
  swiggyFileId,
  existingInvoice,
}) => {

  // ---------------------------------------------------
  // STATES
  // ---------------------------------------------------

  const [file, setFile] =
    useState<File | null>(null);

  const [loading, setLoading] =
    useState(false);

  const [loadingData, setLoadingData] =
    useState(true);

  const [comparison, setComparison] =
    useState<any>(null);

  const [invoice, setInvoice] =
    useState<any>(
      existingInvoice || null
    );

  // ---------------------------------------------------
  // LOAD EXISTING VINCULUM
  // ---------------------------------------------------

  useEffect(() => {

    // -------------------------------------------
    // IF DATA COMING FROM PARENT
    // -------------------------------------------

    if (existingInvoice !== undefined) {

      setInvoice(existingInvoice);

      if (
        existingInvoice?.comparison_remarks
      ) {

        try {

          setComparison(
            typeof existingInvoice.comparison_remarks === "string"
              ? JSON.parse(
                  existingInvoice.comparison_remarks
                )
              : existingInvoice.comparison_remarks
          );

        } catch {

          setComparison(null);
        }
      }

      setLoadingData(false);

      return;
    }

    // -------------------------------------------
    // OTHERWISE LOAD FROM API
    // -------------------------------------------

    loadVinculum();

  }, [
    swiggyFileId,
    existingInvoice
  ]);

  // ---------------------------------------------------
  // LOAD API
  // ---------------------------------------------------

  const loadVinculum = async () => {

    try {

      setLoadingData(true);

      const response =
        await SwiggyServices.getSwiggyVinculumInvoice(
          String(swiggyFileId)
        );

      const invoiceData = response?.vinculum_invoice ?? null;

      setInvoice(invoiceData);

      if (invoiceData?.comparison_remarks) {

        try {

          setComparison(
            typeof invoiceData.comparison_remarks === "string"
              ? JSON.parse(invoiceData.comparison_remarks)
              : invoiceData.comparison_remarks
          );

        } catch {

          setComparison(null);
        }
      }

    } catch (err) {

      console.error(err);

    } finally {

      setLoadingData(false);
    }
  };

  // ---------------------------------------------------
  // CREATE INVOICE
  // ---------------------------------------------------

  const handleUpload = async () => {

    if (!file) {

      toast.error(
        "Please select PDF"
      );

      return;
    }

    try {

      setLoading(true);

      const response =
        await SwiggyServices.processSwiggyVinculumInvoice(
          String(swiggyFileId),
          file
        );

      toast.success(
        "Vinculum invoice processed"
      );

      setInvoice(response);

      setComparison(
        response.comparison
      );

      setFile(null);

      // -------------------------------------------
      // RELOAD DATA
      // -------------------------------------------

      await loadVinculum();

    } catch (err) {

      console.error(err);

      toast.error(
        "Failed processing invoice"
      );

    } finally {

      setLoading(false);
    }
  };

  // ---------------------------------------------------
  // UPDATE INVOICE
  // ---------------------------------------------------

  const handleUpdate = async () => {

    if (
      !file ||
      !invoice?.id
    ) {

      toast.error(
        "Please select PDF"
      );

      return;
    }

    try {

      setLoading(true);

      const response =
        await SwiggyServices.updateSwiggyVinculumInvoice(
          String(swiggyFileId),
          file
        );

      toast.success(
        "Vinculum invoice updated"
      );

      setInvoice(response);

      setComparison(
        response.comparison
      );

      setFile(null);

      // -------------------------------------------
      // RELOAD DATA
      // -------------------------------------------

      await loadVinculum();

    } catch (err) {

      console.error(err);

      toast.error(
        "Failed updating invoice"
      );

    } finally {

      setLoading(false);
    }
  };

  // ---------------------------------------------------
  // LOADING
  // ---------------------------------------------------

  if (loadingData) {

    return (

      <Card>

        <CardContent className="p-6">

          <Skeleton className="h-32 w-full" />

        </CardContent>

      </Card>
    );
  }

  // ---------------------------------------------------
  // UI
  // ---------------------------------------------------

  return (

    <Card className="rounded-2xl shadow-sm">

      <CardContent className="p-6 space-y-6">

        {/* HEADER */}

        <div>

          <h2 className="text-2xl font-semibold">
            Swiggy Vinculum Invoice
          </h2>

          <p className="text-sm text-gray-500 mt-1">
            Upload Vinculum invoice PDF & compare with PO
          </p>

        </div>

        {/* --------------------------------------------------- */}
        {/* NO INVOICE */}
        {/* --------------------------------------------------- */}

        {
          (!invoice || (!invoice.invoice_no && !invoice.external_order_no)) && (

            <div className="space-y-4">

              <Input
                type="file"
                accept=".pdf"
                onChange={(e) => {

                  if (
                    e.target.files?.[0]
                  ) {

                    setFile(
                      e.target.files[0]
                    );
                  }
                }}
              />

              <Button
                onClick={handleUpload}
                disabled={
                  loading || !file
                }
              >
                {
                  loading
                    ? "Processing..."
                    : "Upload Vinculum PDF"
                }
              </Button>

            </div>
          )
        }

        {/* --------------------------------------------------- */}
        {/* EXISTING INVOICE */}
        {/* --------------------------------------------------- */}

        {
          invoice && (invoice.invoice_no || invoice.external_order_no) && (

            <div className="space-y-6">

              {/* STATUS */}

              <div className="
                border
                rounded-2xl
                p-5
                bg-gray-50
              ">

                <div className="
                  flex
                  items-center
                  justify-between
                ">

                  <div>

                    <div className="font-semibold">
                      Vinculum Invoice Uploaded
                    </div>

                    <div className="text-sm text-gray-500 mt-1">
                      Invoice processed successfully
                    </div>

                  </div>

                  <div className="flex items-center gap-3">
                    {invoice.uploaded_vinculum_url && (
                        <a 
                          href={invoice.uploaded_vinculum_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs px-3 py-1 font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors"
                        >
                            View Uploaded Vinculum
                        </a>
                    )}
                    <Badge
                      className={
                        invoice.comparison_status === "matched"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }
                    >
                      {
                        invoice.comparison_status ||
                        "processed"
                      }
                    </Badge>
                  </div>

                </div>

              </div>

              {/* SUMMARY */}

              <div className="
                grid
                grid-cols-1
                md:grid-cols-4
                gap-4
              ">

                <div className="
                  border
                  rounded-2xl
                  p-5
                ">

                  <div className="
                    text-sm
                    text-gray-500
                  ">
                    External Order No
                  </div>

                  <div className="
                    text-lg
                    font-semibold
                    mt-2
                  ">
                    {
                      invoice.external_order_no || "-"
                    }
                  </div>

                </div>

                <div className="
                  border
                  rounded-2xl
                  p-5
                ">

                  <div className="
                    text-sm
                    text-gray-500
                  ">
                    Invoice No
                  </div>

                  <div className="
                    text-lg
                    font-semibold
                    mt-2
                  ">
                    {
                      invoice.invoice_no || "-"
                    }
                  </div>

                </div>

                <div className="
                  border
                  rounded-2xl
                  p-5
                ">

                  <div className="
                    text-sm
                    text-gray-500
                  ">
                    GST Number
                  </div>

                  <div className="
                    text-lg
                    font-semibold
                    mt-2
                    break-all
                  ">
                    {
                      invoice.ship_gst || "-"
                    }
                  </div>

                </div>

                <div className="
                  border
                  rounded-2xl
                  p-5
                ">

                  <div className="
                    text-sm
                    text-gray-500
                  ">
                    Grand Total
                  </div>

                  <div className="
                    text-lg
                    font-semibold
                    mt-2
                  ">
                    ₹ {
                      Number(
                        invoice.grand_total || 0
                      ).toFixed(2)
                    }
                  </div>

                </div>

              </div>

              {/* ADDRESS */}

              <div className="
                border
                rounded-2xl
                p-5
              ">

                <div className="font-semibold mb-3">
                  Shipping Address
                </div>

                <div className="
                  text-sm
                  text-gray-700
                  whitespace-pre-wrap
                ">
                  {
                    invoice.ship_address || "-"
                  }
                </div>

              </div>

              {/* TAX DETAILS */}

              <div className="
                grid
                grid-cols-1
                md:grid-cols-2
                gap-4
              ">

                <div className="
                  border
                  rounded-2xl
                  p-5
                ">

                  <div className="
                    text-sm
                    text-gray-500
                  ">
                    Taxable Amount
                  </div>

                  <div className="
                    text-lg
                    font-semibold
                    mt-2
                  ">
                    ₹ {
                      Number(
                        invoice.taxable_amount || 0
                      ).toFixed(2)
                    }
                  </div>

                </div>

                <div className="
                  border
                  rounded-2xl
                  p-5
                ">

                  <div className="
                    text-sm
                    text-gray-500
                  ">
                    GST Amount
                  </div>

                  <div className="
                    text-lg
                    font-semibold
                    mt-2
                  ">
                    ₹ {
                      Number(
                        invoice.gst_amount || 0
                      ).toFixed(2)
                    }
                  </div>

                </div>

              </div>

              {/* COMPARISON */}

              {
                comparison && (

                  <div className="
                    border
                    rounded-2xl
                    p-5
                    space-y-4
                  ">

                    <div className="font-semibold">
                      Comparison Result
                    </div>

                    {
                      Object.entries(comparison).map(
                        ([key, value]: any) => (

                          <div
                            key={key}
                            className="
                              flex
                              items-center
                              justify-between
                              border-b
                              pb-3
                              gap-4
                            "
                          >

                            <div className="flex-1">

                              <div className="font-medium capitalize">
                                {
                                  key.replaceAll(
                                    "_",
                                    " "
                                  )
                                }
                              </div>

                              <div className="
                                text-sm
                                text-gray-500
                                break-all
                              ">
                                PO: {
                                  String(
                                    value.po || "-"
                                  )
                                }
                              </div>

                              <div className="
                                text-sm
                                text-gray-500
                                break-all
                              ">
                                Invoice: {
                                  String(
                                    value.invoice || "-"
                                  )
                                }
                              </div>

                            </div>

                            <Badge
                              className={
                                value.match
                                  ? "bg-green-100 text-green-700"
                                  : "bg-red-100 text-red-700"
                              }
                            >
                              {
                                value.match
                                  ? "Matched"
                                  : "Mismatch"
                              }
                            </Badge>

                          </div>
                        )
                      )
                    }

                  </div>
                )
              }

              {/* ACTIONS */}

              <div className="
                flex
                flex-wrap
                gap-3
              ">

                {
                  invoice?.invoice_url && (

                    <a
                      href={
                        invoice.invoice_url
                      }
                      target="_blank"
                      rel="noreferrer"
                    >

                      <Button variant="outline">
                        Open Invoice PDF
                      </Button>

                    </a>
                  )
                }

              </div>

              {/* UPDATE */}

              <div className="
                border-t
                pt-6
                space-y-4
              ">

                <div className="font-medium">
                  Replace Existing Invoice
                </div>

                <Input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => {

                    if (
                      e.target.files?.[0]
                    ) {

                      setFile(
                        e.target.files[0]
                      );
                    }
                  }}
                />

                <Button
                  variant="secondary"
                  onClick={handleUpdate}
                  disabled={
                    loading || !file
                  }
                >
                  {
                    loading
                      ? "Updating..."
                      : "Update Vinculum Invoice"
                  }
                </Button>

              </div>

            </div>
          )
        }

      </CardContent>

    </Card>
  );
};

export default SwiggyVinculumSection;