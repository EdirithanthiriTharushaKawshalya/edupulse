import { z } from "zod";
import { apiOriginSchema } from "@edupulse/validation";

const browserDevelopment = process.env.NODE_ENV === "development";
const originSchema = apiOriginSchema(browserDevelopment);
const mobileOrigin = z.union([
  originSchema,
  z.literal("capacitor://localhost"),
]);

export function getMobileOrigins() {
  const configured = process.env.EDUPULSE_MOBILE_ORIGINS?.trim();
  return mobileOrigin.array().parse(configured
    ? configured.split(",").map((origin) => origin.trim())
    : ["https://localhost", "capacitor://localhost"]);
}
