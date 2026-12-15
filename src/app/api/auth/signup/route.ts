import { NextResponse } from "next/server";
import { z } from "zod";
import { signUpUser } from "@/lib/auth/session";

const SignUpSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["farmer", "agent"]).default("farmer"),
  language: z.enum(["en", "am", "om"]).default("en"),
  full_name: z.string().max(120).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SignUpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }
    const user = await signUpUser(parsed.data);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sign up failed" },
      { status: 400 }
    );
  }
}
