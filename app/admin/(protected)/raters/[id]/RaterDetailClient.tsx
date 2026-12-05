"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FormCard, PrimaryButton } from "@/components/form";
import type { FormOption } from "@/lib/data/schemas";

interface RaterDetailPayload {
  rater: {
    rater_id: string;
    status: string;
    consent_version: string;
    data_version: string;
    consent_at: string | null;
    eligibility_at: string | null;
    session_started_at: string | null;
    assigned_at: string | null;
    finished_at: string | null;
    device_type: string;
    browser_family: string;
    university: string | null;
    university_other: string | null;
    department: string | null;
    department_other: string | null;
    age_band: string | null;
    education_level: string | null;
    lit_background: boolean | null;
    lit_description: string | null;
    bangla_reading: string | null;
    poetry_reading: number | null;
    poetry_writing: string | null;
    ai_use: string | null;
    first_language: string | null;
    first_language_other: string | null;
    gender: string | null;
    participated_before: string | null;
    current_position: number;
    flags: string[];
    attention_passed: boolean | null;
    poet_familiarity: Record<string, number> | null;
    decision_reason: string | null;
    comment: string | null;
    assignments: Array<{
      display_order: number;
      type: string;
      pair_id: string | null;
      item_id: string | null;
      llm: string | null;
      llm_type: string | null;
      poet: string | null;
      page_type: number | null;
      ai_position: string | null;
      reserved_at: string | null;
      released_at: string | null;
      answered: boolean;
      shown_at: string | null;
    }>;
  };
  responses: Array<{
    response_id: string;
    display_order: number;
    pair_id: string;
    llm: string | null;
    ai_position: string | null;
    is_attention_check: boolean;
    stars_A: number;
    stars_B: number;
    preferred: string;
    human_guess: string;
    confidence: number;
    familiar_with: string;
    time_on_pair_s: number;
    active_time_s: number;
    answer_changes: number;
  }>;
}

const VALUE_LABELS: Record<string, string> = {
  "27+": "27 or older",
  undergraduate: "Undergraduate",
  postgraduate: "Postgraduate",
  other: "Other",
  never: "Never",
  sometimes: "Sometimes",
  weekly: "A few times a week",
  daily: "Every day",
  often: "Often",
  bangla: "Bangla",
  man: "Man",
  woman: "Woman",
  no_answer: "Prefer not to say",
  yes: "Yes",
  no: "No",
  not_sure: "Not sure",
};

function labelFor(code: string | null, options?: readonly FormOption[], otherText?: string | null): string {
  if (!code) return "—";
  if (options) {
    const match = options.find((o) => o.code === code);
    if (code === "other" && otherText) {
      return `${match?.label ?? "Other"}: ${otherText}`;
    }
    if (match) return match.label;
  }
  if (code === "other" && otherText) {
    return `Other: ${otherText}`;
  }
  return VALUE_LABELS[code] ?? code;
}

export function RaterDetailClient({
  raterId,
  universities,
  departments,
}: {
  raterId: string;
  universities: readonly FormOption[];
  departments: readonly FormOption[];
}) {
  const [data, setData] = useState<RaterDetailPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flagging, setFlagging] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/raters/${encodeURIComponent(raterId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as RaterDetailPayload;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load rater detail.");
        }
      });
    return () => {
      active = false;
    };
  }, [raterId]);

  const reloadDetail = useCallback(async () => {
    const res = await fetch(`/api/admin/raters/${encodeURIComponent(raterId)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    setData((await res.json()) as RaterDetailPayload);
  }, [raterId]);

  async function handleFlagTest() {
    if (flagging) return;
    setFlagging(true);
    try {
      const res = await fetch(`/api/admin/raters/${encodeURIComponent(raterId)}/flag-test`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await reloadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to flag rater.");
    } finally {
      setFlagging(false);
    }
  }

  if (error && !data) {
    return (
      <FormCard>
        <p className="field-error" role="alert">
          {error}
        </p>
        <Link href="/admin/raters" className="admin-inline-link">
          Back to raters
        </Link>
      </FormCard>
    );
  }

  if (!data) {
    return (
      <FormCard>
        <h1 className="admin-heading">Rater {raterId}</h1>
        <p className="admin-muted">Loading rater detail...</p>
      </FormCard>
    );
  }

  const { rater, responses } = data;
  const isMarkedTest = rater.flags.includes("test");

  const backgroundRows: Array<[string, string]> = [
    ["University", labelFor(rater.university, universities, rater.university_other)],
    ["Department", labelFor(rater.department, departments, rater.department_other)],
    ["Age", labelFor(rater.age_band)],
    ["Current level of study", labelFor(rater.education_level)],
    [
      "Bangla literature / poetry background",
      rater.lit_background === null
        ? "—"
        : rater.lit_background
          ? `Yes (${rater.lit_description || ""})`
          : "No",
    ],
    ["Reads anything in Bangla", labelFor(rater.bangla_reading)],
    ["Reads poetry (1-5)", rater.poetry_reading === null ? "—" : String(rater.poetry_reading)],
    ["Writes poems", labelFor(rater.poetry_writing)],
    ["Uses AI chatbots", labelFor(rater.ai_use)],
    [
      "First language",
      labelFor(rater.first_language, undefined, rater.first_language_other),
    ],
    ["Gender", labelFor(rater.gender)],
    ["Taken part before", labelFor(rater.participated_before)],
    [
      "Attention check",
      rater.attention_passed === null ? "—" : rater.attention_passed ? "Pass" : "Fail",
    ],
    ["Decision reason", rater.decision_reason || "—"],
    ["Comment", rater.comment || "—"],
  ];

  return (
    <>
      <FormCard accentTop>
        <div className="admin-controls-row" style={{ justifyContent: "space-between" }}>
          <div>
            <p className="admin-muted" style={{ marginBottom: "4px" }}>
              <Link href="/admin/raters" className="admin-inline-link">
                Raters
              </Link>{" "}
              / {rater.rater_id}
            </p>
            <h1 className="admin-heading">{rater.rater_id}</h1>
            <p className="admin-muted">
              Status: {rater.status} · Position: {rater.current_position} · Flags:{" "}
              {rater.flags.length > 0 ? rater.flags.join(", ") : "none"}
            </p>
          </div>
          <PrimaryButton
            onClick={handleFlagTest}
            disabled={flagging || isMarkedTest}
          >
            {isMarkedTest ? "Marked as test" : flagging ? "Marking..." : "Mark as test"}
          </PrimaryButton>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </FormCard>

      <FormCard>
        <h2 className="admin-subheading">Background and feedback</h2>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <tbody>
              {backgroundRows.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row" style={{ width: "260px" }}>
                    {k}
                  </th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormCard>

      {rater.poet_familiarity && (
        <FormCard>
          <h2 className="admin-subheading">Poet familiarity (1-5)</h2>
          <div className="admin-table-scroll">
            <table className="admin-table">
              <tbody>
                {Object.entries(rater.poet_familiarity).map(([poet, score]) => (
                  <tr key={poet}>
                    <th scope="row">{poet}</th>
                    <td>{score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FormCard>
      )}

      <FormCard>
        <h2 className="admin-subheading">Assignments ({rater.assignments.length})</h2>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Type</th>
                <th scope="col">Page</th>
                <th scope="col">Pair / Item</th>
                <th scope="col">LLM</th>
                <th scope="col">AI side</th>
                <th scope="col">Answered</th>
                <th scope="col">Reserved</th>
                <th scope="col">Released</th>
              </tr>
            </thead>
            <tbody>
              {rater.assignments.map((a) => (
                <tr key={a.display_order}>
                  <td>{a.display_order}</td>
                  <td>{a.type}</td>
                  <td>{a.page_type ?? "—"}</td>
                  <td>{a.pair_id ?? a.item_id ?? "—"}</td>
                  <td>{a.llm ?? "—"}</td>
                  <td>{a.ai_position ?? "—"}</td>
                  <td>{a.answered ? "Yes" : "No"}</td>
                  <td>{a.reserved_at ? new Date(a.reserved_at).toLocaleString() : "—"}</td>
                  <td>{a.released_at ? new Date(a.released_at).toLocaleString() : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormCard>

      <FormCard>
        <h2 className="admin-subheading">Responses ({responses.length})</h2>
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Pair</th>
                <th scope="col">LLM</th>
                <th scope="col">AI side</th>
                <th scope="col">Stars A</th>
                <th scope="col">Stars B</th>
                <th scope="col">Preferred</th>
                <th scope="col">Human guess</th>
                <th scope="col">Conf</th>
                <th scope="col">Familiar</th>
                <th scope="col">Time (s)</th>
              </tr>
            </thead>
            <tbody>
              {responses.map((resp) => (
                <tr key={resp.response_id}>
                  <td>{resp.display_order}</td>
                  <td>{resp.pair_id}</td>
                  <td>{resp.llm ?? "—"}</td>
                  <td>{resp.ai_position ?? "—"}</td>
                  <td>{resp.stars_A}</td>
                  <td>{resp.stars_B}</td>
                  <td>{resp.preferred}</td>
                  <td>{resp.human_guess}</td>
                  <td>{resp.confidence}</td>
                  <td>{resp.familiar_with}</td>
                  <td>{resp.time_on_pair_s}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormCard>
    </>
  );
}
