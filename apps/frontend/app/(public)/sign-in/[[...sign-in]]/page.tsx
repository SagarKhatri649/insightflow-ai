import { SignIn } from "@clerk/nextjs";
import { randomUUID } from "node:crypto";
import { connection } from "next/server";

import AuthHandoffMarker from "@/components/auth/auth-handoff-marker";
import {
  buildAuthCompletionUrl,
  buildAuthPath,
  parsePlanId,
} from "@/lib/plan-selection";

type SignInPageProps = {
  searchParams: Promise<{
    plan?: string | string[];
  }>;
};

export default async function Page({ searchParams }: SignInPageProps) {
  await connection();
  const params = await searchParams;
  const planId = parsePlanId(params.plan);
  const handoff = randomUUID();
  const completionUrl = buildAuthCompletionUrl("sign-in", handoff, planId);

  return (
    <section className="flex min-h-[calc(100vh-5rem)] items-center justify-center bg-landing-bg px-4 py-12 sm:py-16">
      <div className="flex w-full justify-center">
        <AuthHandoffMarker flow="sign-in" handoff={handoff} />
        <SignIn
          fallbackRedirectUrl={completionUrl}
          signUpUrl={buildAuthPath("sign-up", planId)}
        />
      </div>
    </section>
  );
}
