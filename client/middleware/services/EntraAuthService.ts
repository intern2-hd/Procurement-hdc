type ApiEnvelope = {
  data?: {
    token?: unknown;
    message?: unknown;
  };
  token?: unknown;
  message?: unknown;
};

export async function exchangeMicrosoftLoginCode(
  code: string,
): Promise<string> {
  const baseUrl = (
    process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
  ).replace(/\/+$/, "");

  const response = await fetch(`${baseUrl}/user/microsoft/exchange`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ code }),
  });

  const result = (await response.json().catch(() => ({}))) as ApiEnvelope;
  const payload = result.data ?? result;

  if (!response.ok) {
    const message =
      typeof payload.message === "string"
        ? payload.message
        : "Microsoft login code exchange failed.";
    throw new Error(message);
  }

  if (typeof payload.token !== "string") {
    throw new Error("Procure did not return a login token.");
  }

  return payload.token;
}