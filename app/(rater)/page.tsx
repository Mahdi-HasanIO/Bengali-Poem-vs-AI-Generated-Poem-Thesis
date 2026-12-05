import Link from "next/link";
import { FormCard } from "@/components/form/FormCard";
import { HeaderCard } from "@/components/form/HeaderCard";
import { MessageCard } from "@/components/form/MessageCard";
import { resolveWelcomeState } from "@/lib/auth/rater-guard";
import { getConsent } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const state = await resolveWelcomeState();

  if (state.kind === "closed") {
    return (
      <main className="study-shell">
        <MessageCard title="Study closed" message="This study is closed." />
      </main>
    );
  }

  if (state.kind === "complete") {
    return (
      <main className="study-shell">
        <MessageCard
          title="Study complete"
          message="You have already taken part in this study. Thank you."
        />
      </main>
    );
  }

  if (state.kind === "expired") {
    return (
      <main className="study-shell">
        <MessageCard
          title="Session expired"
          message="This session has expired. The answers you gave were saved. Thank you."
        />
      </main>
    );
  }

  if (state.kind === "resume") {
    return (
      <main className="study-shell">
        <MessageCard
          title="Continue your session"
          message="You have an unfinished session in progress. Select Continue to pick up where you left off."
        >
          <Link href={state.resumePath} className="primary-button">
            Continue
          </Link>
        </MessageCard>
      </main>
    );
  }

  const consent = getConsent();

  return (
    <main className="study-shell">
      <HeaderCard
        title={consent.title}
        descriptions={[
          "You will read short Bangla poems in pairs and answer a few questions about each pair. It takes about 15-20 minutes and must be done in one sitting.",
          "Please keep your student ID ready. You will need it once, to make sure nobody takes part twice.",
        ]}
      />
      <FormCard>
        <p className="note-text">
          Please complete the study in one browser. If you opened this link inside Facebook
          or Messenger, open it in Chrome or Safari first.
        </p>
      </FormCard>
      <div className="actions-bar">
        <Link href="/consent" className="primary-button">
          Start
        </Link>
      </div>
    </main>
  );
}
