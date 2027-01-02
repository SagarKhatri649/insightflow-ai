import { SignUp } from "@clerk/nextjs";
import { randomUUID } from "node:crypto";
import { connection } from "next/server";

import AuthHandoffMarker from "@/components/auth/auth-handoff-marker";
import {
  buildAuthCompletionUrl,
  buildAuthPath,
  parsePlanId,
} from "@/lib/plan-selection";

type SignUpPageProps = {
  searchParams: Promise<{
    plan?: string | string[];
  }>;
};

export default async function Page({ searchParams }: SignUpPageProps) {
  await connection();
  const params = await searchParams;
  const planId = parsePlanId(params.plan);
  const handoff = randomUUID();
  const completionUrl = buildAuthCompletionUrl("sign-up", handoff, planId);

  return (
    <section className="flex min-h-[calc(100vh-5rem)] items-center justify-center bg-landing-bg px-4 py-12 sm:py-16">
      <div className="flex w-full justify-center">
        <AuthHandoffMarker flow="sign-up" handoff={handoff} />
        <SignUp
          fallbackRedirectUrl={completionUrl}
          signInUrl={buildAuthPath("sign-in", planId)}
        />
      </div>
    </section>
  );
}
