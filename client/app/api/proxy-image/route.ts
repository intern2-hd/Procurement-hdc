import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");

  if (!url) {
    return new NextResponse("Missing url parameter", { status: 400 });
  }

  try {
    const response = await fetch(url);

    if (!response.ok) {
      return new NextResponse(`Failed to fetch image: ${response.statusText}`, { status: response.status });
    }

    // Pass along the content type, default to jpeg if missing
    const contentType = response.headers.get("Content-Type") || "image/jpeg";
    const headers = new Headers();
    headers.set("Content-Type", contentType);
    // Tell the browser to cache this aggressively
    headers.set("Cache-Control", "public, max-age=31536000, immutable");

    // Crucial: Add CORS headers so the browser client-side fetch can read it
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");

    // Return the response body stream directly to prevent memory buffering
    return new NextResponse(response.body, {
      status: response.status,
      headers,
    });
  } catch (error) {
    console.error("[proxy-image] Error:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
