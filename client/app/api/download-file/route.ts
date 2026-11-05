import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  const filename =
    req.nextUrl.searchParams.get("filename") || "commercial_invoice.pdf";

  if (!url) {
    return new NextResponse("Missing url parameter", { status: 400 });
  }

  try {
    let fetchUrl = url;
    // For SharePoint or OneDrive URLs, ensure download=1 to get the file stream
    if (fetchUrl.includes("sharepoint.com") || fetchUrl.includes("onedrive")) {
      fetchUrl = fetchUrl.includes("?")
        ? `${fetchUrl}&download=1`
        : `${fetchUrl}?download=1`;
    }

    // Safely encode any spaces or unescaped characters in the URL path (e.g. ticket 2005)
    try {
      fetchUrl = new URL(fetchUrl).href;
    } catch {
      // fallback to original if parsing fails
    }

    const response = await fetch(fetchUrl, {
      redirect: "follow",
    });

    if (!response.ok) {
      return new NextResponse(`Failed to fetch file: ${response.statusText}`, {
        status: response.status,
      });
    }

    const contentType = response.headers.get("content-type") || "application/pdf";
    // Sanitize filename to avoid header injection or illegal file system characters
    const safeFilename =
      filename.replace(/[/\\?%*:|"<>]/g, "_").trim() || "invoice.pdf";

    const headers = new Headers();
    headers.set("Content-Type", contentType);
    headers.set("Content-Disposition", `attachment; filename="${safeFilename}"`);
    headers.set("Access-Control-Allow-Origin", "*");

    return new NextResponse(response.body, {
      status: 200,
      headers,
    });
  } catch (error: any) {
    console.error("[download-file] Error:", error);
    return new NextResponse(`Internal Server Error: ${error?.message || error}`, {
      status: 500,
    });
  }
}
