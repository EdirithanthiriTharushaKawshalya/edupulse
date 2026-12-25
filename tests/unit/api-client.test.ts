import { expect, test } from "vitest";
import { createApiClient } from "@edupulse/api-client";
import { apiOriginSchema } from "@edupulse/validation";

test("accepts HTTPS origins and explicitly enabled loopback development", () => {
  expect(apiOriginSchema().parse("https://api.example.org/")).toBe("https://api.example.org");
  expect(apiOriginSchema(true).parse("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
});

test.each([
  "http://api.example.org", "http://127.0.0.1:3000", "https://user:pw@example.org",
  "file:///tmp/mock", "https://example.org/extra", "https://example.org/?debug=true",
])("rejects insecure or ambiguous API origin %s", (value) => {
  expect(apiOriginSchema().safeParse(value).success).toBe(false);
});

test("loads and validates the public API contract without browser credentials", async () => {
  const fetcher: typeof fetch = async (url, options) => {
    expect(String(url)).toBe("https://example.org/api/v1/status");
    expect(options?.credentials).toBe("omit");
    expect(options?.redirect).toBe("error");
    return Response.json({ service: "edupulse", apiVersion: 1 });
  };
  await expect(createApiClient("https://example.org", { fetcher }).status())
    .resolves.toEqual({ service: "edupulse", apiVersion: 1 });
});

test("rejects unexpected service payloads and failed requests", async () => {
  const badPayload = createApiClient("https://example.org", {
    fetcher: async () => Response.json({ service: "edupulse", apiVersion: 2 }),
  });
  const unavailable = createApiClient("https://example.org", {
    fetcher: async () => new Response(null, { status: 503 }),
  });
  await expect(badPayload.status()).rejects.toThrow();
  await expect(unavailable.status()).rejects.toThrow("unavailable");
});

test("student summary transfers an explicit bearer token without cookies and validates the response", async () => {
  const fetcher: typeof fetch = async (url, options) => {
    expect(String(url)).toBe("https://example.org/api/v1/student/overview?batch=example-batch");
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer synthetic-token");
    expect(options?.credentials).toBe("omit");
    return Response.json({ access: "RESTRICTED", papers: [], releasedResults: [] });
  };
  await expect(createApiClient("https://example.org", { fetcher }).studentOverview("example-batch", "synthetic-token"))
    .resolves.toMatchObject({ access: "RESTRICTED" });
});

test("signed PDF upload never forwards application credentials to Storage", async () => {
  const assetId = "a0c7483b-87fa-4fd8-9ad6-ca5bd55a68e8";
  const uploadUrl = `https://project.supabase.co/storage/v1/object/upload/sign/edu-quarantine/${assetId}.pdf?token=synthetic`;
  const fetcher: typeof fetch = async (url, options) => {
    const headers = new Headers(options?.headers);
    if (String(url).startsWith("https://api.example.org/")) {
      expect(options?.method).toBe("POST");
      expect(headers.get("authorization")).toBe("Bearer synthetic-session");
      return Response.json({ assetId, uploadUrl, state: "QUARANTINE" });
    }
    expect(String(url)).toBe(uploadUrl);
    expect(headers.has("authorization")).toBe(false);
    expect(headers.get("x-upsert")).toBe("false");
    expect(options?.method).toBe("PUT");
    return new Response(null, { status: 200 });
  };
  await expect(createApiClient("https://api.example.org", { fetcher }).uploadSubmission(
    "assignment", new Blob(["%PDF-1.7 fixture"]), "synthetic-session",
  )).resolves.toEqual({ assetId, state: "QUARANTINE" });
});
