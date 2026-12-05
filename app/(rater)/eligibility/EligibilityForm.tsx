"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormCard } from "@/components/form/FormCard";
import { HeaderCard } from "@/components/form/HeaderCard";
import { PrimaryButton } from "@/components/form/PrimaryButton";
import { QuestionCard } from "@/components/form/QuestionCard";
import { TextAnswer } from "@/components/form/TextAnswer";
import type { FormOption } from "@/lib/data/schemas";

const PRIVACY_HINT = "Please do not write your name, phone number or email here.";
const STUDENT_ID_PRIVACY_HINT =
  "Your ID is used only to stop the same person taking part twice. The server turns it into a code with a secret key and never saves the ID itself. The key is deleted when data collection ends.";

export function EligibilityForm({
  universities,
  departments,
  contactEmail,
  idMinLength,
  idMaxLength,
}: {
  universities: readonly FormOption[];
  departments: readonly FormOption[];
  contactEmail: string;
  idMinLength: number;
  idMaxLength: number;
}) {
  const router = useRouter();
  const [university, setUniversity] = useState("");
  const [universityOther, setUniversityOther] = useState("");
  const [department, setDepartment] = useState("");
  const [departmentOther, setDepartmentOther] = useState("");
  const [studentId, setStudentId] = useState("");

  const [univError, setUnivError] = useState<string | null>(null);
  const [deptError, setDeptError] = useState<string | null>(null);
  const [idError, setIdError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function validate(): boolean {
    let valid = true;
    setUnivError(null);
    setDeptError(null);
    setIdError(null);
    setFormError(null);

    if (!university) {
      setUnivError("Please select your university.");
      valid = false;
    } else if (university === "other" && universityOther.trim().length === 0) {
      setUnivError("Please enter the name of your university.");
      valid = false;
    }

    if (!department) {
      setDeptError("Please select your department.");
      valid = false;
    } else if (department === "other" && departmentOther.trim().length === 0) {
      setDeptError("Please enter the name of your department.");
      valid = false;
    }

    const trimmedId = studentId.trim();
    const normalisedId = trimmedId.toUpperCase().replace(/[\s\-/]+/g, "");
    if (trimmedId.length === 0) {
      setIdError("Please enter your student ID.");
      valid = false;
    } else if (!/^[A-Za-z0-9 \-/]+$/.test(trimmedId)) {
      setIdError("Student ID may only contain letters, numbers, spaces, hyphens and slashes.");
      valid = false;
    } else if (normalisedId.length < idMinLength || normalisedId.length > idMaxLength) {
      setIdError(
        `Student ID must be between ${idMinLength} and ${idMaxLength} letters or numbers.`
      );
      valid = false;
    }

    return valid;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !validate()) return;

    setSubmitting(true);
    setFormError(null);

    try {
      const res = await fetch("/api/eligibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          university,
          university_other: university === "other" ? universityOther.trim() : "",
          department,
          department_other: department === "other" ? departmentOther.trim() : "",
          student_id: studentId,
        }),
      });

      if (res.ok) {
        setStudentId("");
        router.replace("/about-you");
        router.refresh();
        return;
      }

      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (data?.error === "ID_ALREADY_USED") {
        setIdError(
          `This student ID has already been used for this study. If you think this is a mistake, please contact the researchers at ${contactEmail}.`
        );
        return;
      }

      if (
        data?.error === "NO_SESSION" ||
        data?.error === "SESSION_EXPIRED" ||
        data?.error === "ALREADY_COMPLETE" ||
        data?.error === "STUDY_CLOSED"
      ) {
        router.replace("/");
        router.refresh();
        return;
      }

      setFormError("Your answers could not be saved. Please try again.");
    } catch {
      setFormError("Your answers could not be saved. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="study-form-column" noValidate>
      <HeaderCard
        title="Your university"
        descriptions={[
          "These answers describe the group of readers and prevent the same person from taking part twice.",
        ]}
        showRequiredNote
      />

      <QuestionCard
        title="Your university"
        required
        fieldId="university-select"
        error={univError}
        errorId="university-error"
      >
        <span className="field-underline-wrap">
          <select
            id="university-select"
            className="select-input"
            value={university}
            onChange={(e) => {
              setUniversity(e.target.value);
              setUnivError(null);
            }}
            aria-describedby={univError ? "university-error" : undefined}
            aria-invalid={Boolean(univError)}
          >
            <option value="">Select your university</option>
            {universities.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </span>

        {university === "other" && (
          <div className="conditional-field">
            <label htmlFor="university-other-input" className="question-title">
              Name of your university
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            </label>
            <TextAnswer
              id="university-other-input"
              value={universityOther}
              onChange={(val) => {
                setUniversityOther(val);
                setUnivError(null);
              }}
              maxLength={80}
              ariaDescribedBy="university-other-hint"
              ariaInvalid={Boolean(univError)}
            />
            <p id="university-other-hint" className="field-hint">
              {PRIVACY_HINT}
            </p>
          </div>
        )}
      </QuestionCard>

      <QuestionCard
        title="Your department"
        required
        fieldId="department-select"
        error={deptError}
        errorId="department-error"
      >
        <span className="field-underline-wrap">
          <select
            id="department-select"
            className="select-input"
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value);
              setDeptError(null);
            }}
            aria-describedby={deptError ? "department-error" : undefined}
            aria-invalid={Boolean(deptError)}
          >
            <option value="">Select your department</option>
            {departments.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </span>

        {department === "other" && (
          <div className="conditional-field">
            <label htmlFor="department-other-input" className="question-title">
              Name of your department
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            </label>
            <TextAnswer
              id="department-other-input"
              value={departmentOther}
              onChange={(val) => {
                setDepartmentOther(val);
                setDeptError(null);
              }}
              maxLength={80}
              ariaDescribedBy="department-other-hint"
              ariaInvalid={Boolean(deptError)}
            />
            <p id="department-other-hint" className="field-hint">
              {PRIVACY_HINT}
            </p>
          </div>
        )}
      </QuestionCard>

      <QuestionCard
        title="Your student ID"
        required
        fieldId="student-id-input"
        hint={`Format: enter your full university ID (e.g., 231-115-001 or 2021331001; ${idMinLength}–${idMaxLength} letters or numbers; hyphens, slashes, and spaces are okay). ${STUDENT_ID_PRIVACY_HINT}`}
        hintId="student-id-hint"
        error={idError}
        errorId="student-id-error"
      >
        <TextAnswer
          id="student-id-input"
          value={studentId}
          onChange={(val) => {
            setStudentId(val);
            setIdError(null);
          }}
          maxLength={64}
          placeholder="e.g., 231-115-001"
          autoComplete="off"
          ariaDescribedBy={
            idError ? "student-id-hint student-id-error" : "student-id-hint"
          }
          ariaInvalid={Boolean(idError)}
        />
      </QuestionCard>

      {formError && (
        <FormCard className="inline-error-card">
          <p className="inline-error-card__text" role="alert">
            {formError}
          </p>
        </FormCard>
      )}

      <div className="actions-bar">
        <PrimaryButton
          type="submit"
          disabled={submitting}
          loading={submitting}
          loadingLabel="Checking..."
        >
          Next
        </PrimaryButton>
      </div>
    </form>
  );
}
