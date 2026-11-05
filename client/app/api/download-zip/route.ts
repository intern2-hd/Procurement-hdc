import { NextRequest, NextResponse } from "next/server";
// @ts-ignore
import UZIP from "uzip";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { files, zipFilename } = body as {
      files: Array<{ url: string; filename: string }>;
      zipFilename?: string;
    };

    if (!Array.isArray(files) || files.length === 0) {
      return new NextResponse("No files provided", { status: 400 });
    }

    const archiveFiles: Record<string, Uint8Array> = {};

    // Concurrently fetch files (up to 6 at a time to prevent socket saturation)
    const chunkSize = 6;
    for (let i = 0; i < files.length; i += chunkSize) {
      const chunk = files.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (file, idx) => {
          if (!file.url) return;
          try {
            let fetchUrl = file.url;
            if (
              fetchUrl.includes("sharepoint.com") ||
              fetchUrl.includes("onedrive")
            ) {
              fetchUrl = fetchUrl.includes("?")
                ? `${fetchUrl}&download=1`
                : `${fetchUrl}?download=1`;
            }

            // Safely encode any unescaped characters in URL path
            try {
              fetchUrl = new URL(fetchUrl).href;
            } catch {}

            const res = await fetch(fetchUrl, { redirect: "follow" });
            if (res.ok) {
              const arrayBuffer = await res.arrayBuffer();
              let cleanName = (file.filename || `invoice_${i + idx + 1}.pdf`)
                .replace(/[/\\?%*:|"<>]/g, "_")
                .trim();
              if (!cleanName.toLowerCase().endsWith(".pdf")) {
                cleanName += ".pdf";
              }
              // Handle potential duplicate filenames in the archive
              if (archiveFiles[cleanName]) {
                const parts = cleanName.split(".pdf");
                cleanName = `${parts[0]}_${i + idx + 1}.pdf`;
              }
              archiveFiles[cleanName] = new Uint8Array(arrayBuffer);
            } else {
              console.warn(
                `[download-zip] Failed to fetch ${file.url}: HTTP ${res.status}`,
              );
            }
          } catch (err) {
            console.error(`[download-zip] Error fetching ${file.url}:`, err);
          }
        }),
      );
    }

    const fileKeys = Object.keys(archiveFiles);
    if (fileKeys.length === 0) {
      return new NextResponse("Failed to download any of the invoice files", {
        status: 500,
      });
    }

    const zipBuffer = UZIP.encode(archiveFiles);
    const finalZipName = (zipFilename || "Commercial_Invoices.zip")
      .replace(/[/\\?%*:|"<>]/g, "_")
      .trim();

    const headers = new Headers();
    headers.set("Content-Type", "application/zip");
    headers.set("Content-Disposition", `attachment; filename="${finalZipName}"`);

    return new NextResponse(zipBuffer, {
      status: 200,
      headers,
    });
  } catch (error: any) {
    console.error("[download-zip] Fatal error:", error);
    return new NextResponse(`Internal Server Error: ${error?.message || error}`, {
      status: 500,
    });
  }
}
