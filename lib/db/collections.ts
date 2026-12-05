import "server-only";
import type { CollectionReference, DocumentReference } from "firebase-admin/firestore";
import { getDb } from "./firestore";
import type {
  AdminAuditDoc,
  AdminDoc,
  CoverageDoc,
  IdLockDoc,
  RaterDoc,
  ResponseDoc,
  StudyConfigDoc,
  SummaryDoc,
} from "./types";

export function studyConfigRef(): DocumentReference<StudyConfigDoc> {
  return getDb().collection("config").doc("study") as DocumentReference<StudyConfigDoc>;
}

export function coverageRef(): DocumentReference<CoverageDoc> {
  return getDb().collection("counters").doc("coverage") as DocumentReference<CoverageDoc>;
}

export function summaryRef(): DocumentReference<SummaryDoc> {
  return getDb().collection("counters").doc("summary") as DocumentReference<SummaryDoc>;
}

export function ratersCollection(): CollectionReference<RaterDoc> {
  return getDb().collection("raters") as CollectionReference<RaterDoc>;
}

export function raterRef(raterId: string): DocumentReference<RaterDoc> {
  return ratersCollection().doc(raterId);
}

export function responsesCollection(): CollectionReference<ResponseDoc> {
  return getDb().collection("responses") as CollectionReference<ResponseDoc>;
}

export function responseRef(responseId: string): DocumentReference<ResponseDoc> {
  return responsesCollection().doc(responseId);
}

export function adminsCollection(): CollectionReference<AdminDoc> {
  return getDb().collection("admins") as CollectionReference<AdminDoc>;
}

export function adminRef(email: string): DocumentReference<AdminDoc> {
  return adminsCollection().doc(email.toLowerCase());
}

export function adminAuditCollection(): CollectionReference<AdminAuditDoc> {
  return getDb().collection("admin_audit") as CollectionReference<AdminAuditDoc>;
}

export function idLocksCollection(): CollectionReference<IdLockDoc> {
  return getDb().collection("id_locks") as CollectionReference<IdLockDoc>;
}

export function idLockRef(idHash: string): DocumentReference<IdLockDoc> {
  return idLocksCollection().doc(idHash);
}
