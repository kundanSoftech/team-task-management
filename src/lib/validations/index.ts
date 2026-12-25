import { z } from "zod";

const optionalDate = z.string().nullable();
const inOrder = (a: string | null, b: string | null) => !a || !b || a <= b;
const optionalNumber = (max: number) => z.number("Enter a number").min(0, "Can't be negative").max(max, `Must be ${max} or less`).nullable();

export const password = z.string().min(10, "Use at least 10 characters").max(72, "Use 72 characters or fewer");
export const email = z.email("Enter a valid email address");

export const projectSchema = z.object({
  name: z.string().trim().min(1, "Enter a project name").max(160),
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}$/, "2 to 10 letters or digits, starting with a letter"),
  start_date: optionalDate, end_date: optionalDate,
}).refine((v) => inOrder(v.start_date, v.end_date), { path: ["end_date"], message: "End date must be after the start date" });

export const milestoneSchema = z.object({
  project_id: z.string("Choose a project"), name: z.string().trim().min(1, "Enter a milestone name").max(160),
  start_date: optionalDate, due_date: optionalDate,
}).refine((v) => inOrder(v.start_date, v.due_date), { path: ["due_date"], message: "Due date must be after the start date" });

export const sprintSchema = z.object({
  project_id: z.string("Choose a project"), name: z.string().trim().min(1, "Enter a sprint name").max(160),
  number: z.number("Enter a sprint number").int().min(1, "Must be 1 or more"),
  start_date: z.string("Choose a start date"), end_date: z.string("Choose an end date"),
}).refine((v) => inOrder(v.start_date, v.end_date), { path: ["end_date"], message: "End date must be after the start date" });

export const taskSchema = z.object({
  project_id: z.string("Choose a project"), title: z.string().trim().min(1, "Enter a title").max(240),
  start_date: optionalDate, due_date: optionalDate,
  estimated_hours: optionalNumber(99999), actual_hours: optionalNumber(99999), story_points: optionalNumber(1000),
}).refine((v) => inOrder(v.start_date, v.due_date), { path: ["due_date"], message: "Due date must be after the start date" });

export const noteSchema = z.object({ title: z.string().trim().min(1, "Enter a title").max(200) });
export const commandSchema = z.object({ title: z.string().trim().min(1, "Enter a title").max(200), content: z.string().min(1, "Enter the command") });

export type Errors = Record<string, string>;
export function validate(schema: z.ZodType, value: unknown): Errors {
  const result = schema.safeParse(value);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [String(i.path[0] ?? "form"), i.message]).reverse());
}
