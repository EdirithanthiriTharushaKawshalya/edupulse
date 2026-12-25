export async function readBoundedJson(request: Request, maxBytes = 8192): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("A JSON request body is required.");
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let length = 0;
    let json = "";
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw new RangeError("Request body is too large.");
      }
      json += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}
