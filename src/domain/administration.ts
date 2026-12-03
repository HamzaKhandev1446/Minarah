import { z } from "zod";
export const mosqueEntitySchema = z.object({
  name: z.string().trim().min(2).max(160),
  heading: z.string().trim().max(160),
  sect: z.string().trim().max(120),
  subSect: z.string().trim().max(120),
  addressLine: z.string().trim().min(2).max(250),
  locality: z.string().trim().max(120),
  city: z.string().trim().min(2).max(120),
});
export type MosqueEntityInput = z.infer<typeof mosqueEntitySchema>;
