import { z } from "zod";

const questionSchema = z.object({
  id: z.string().uuid(),
  label: z.string().trim().min(1, "Enter the registration question.").max(160),
  required: z.boolean(),
  options: z.array(z.string().trim().max(120)).max(24)
    .transform((options) => Array.from(new Set(options.filter(Boolean))))
    .refine((options) => options.length <= 12, "Enter at most 12 choices.").default([]),
});

export const registrationQuestionsSchema = z.array(questionSchema).max(12)
  .refine((questions) => new Set(questions.map(({ id }) => id)).size === questions.length, "Each question must have a unique ID.");

export type RegistrationQuestion = z.infer<typeof questionSchema>;
export type RegistrationAnswer = { id: string; label: string; answer: string };

export function readRegistrationQuestions(value: string | null) {
  return value ? registrationQuestionsSchema.parse(JSON.parse(value)) : [];
}

export function readRegistrationAnswers(value: string | null): RegistrationAnswer[] {
  return value ? JSON.parse(value) : [];
}
