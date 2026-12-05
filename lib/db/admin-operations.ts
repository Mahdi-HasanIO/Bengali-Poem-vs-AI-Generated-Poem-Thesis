import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import type { LlmType } from "@/lib/study/assign";
import {
  adminAuditCollection,
  adminRef,
  adminsCollection,
  raterRef,
  ratersCollection,
  responseRef,
  responsesCollection,
  studyConfigRef,
} from "./collections";
import { getDb, timestampFromMillis } from "./firestore";
import { recordRead, recordWrite } from "./metrics";
import { getResponsesForRater, getRater, getStudyConfig, releaseExpiredRaters } from "./operations";
import type {
  AdminAuditDoc,
  AdminDoc,
  RaterDoc,
  RaterStatus,
  ResponseDoc,
  StudyConfigDoc,
} from "./types";

export class AdminDbError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AdminDbError";
    this.status = status;
    this.code = code;
  }
}

export async function writeAdminAudit(
  email: string,
  action: AdminAuditDoc["action"],
  detail: string,
  nowMs = Date.now()
): Promise<void> {
  await adminAuditCollection().add({
    at: timestampFromMillis(nowMs),
    email,
    action,
    detail,
  });
  recordWrite(1);
}

export async function getAdminDoc(email: string): Promise<AdminDoc | null> {
  const snap = await adminRef(email).get();
  recordRead(1);
  return snap.exists ? snap.data()! : null;
}

export async function listAdmins(): Promise<AdminDoc[]> {
  const snap = await adminsCollection().orderBy("added_at", "desc").get();
  recordRead(Math.max(1, snap.size));
  return snap.docs.map((d) => d.data());
}

export async function updateAdminLogin(
  email: string,
  uid: string,
  nowMs: number
): Promise<void> {
  await adminRef(email).update({
    uid,
    last_login_at: timestampFromMillis(nowMs),
  });
  recordWrite(1);
}

export async function createAdminDoc(params: {
  email: string;
  addedBy: string;
  nowMs: number;
}): Promise<AdminDoc> {
  const db = getDb();
  const doc: AdminDoc = {
    email: params.email,
    role: "admin",
    added_by: params.addedBy,
    added_at: timestampFromMillis(params.nowMs),
    uid: null,
    last_login_at: null,
  };

  await db.runTransaction(async (tx) => {
    const ref = adminRef(params.email);
    const snap = await tx.get(ref);
    recordRead(1);
    if (snap.exists) {
      throw new AdminDbError(409, "ALREADY_EXISTS", "This email is already an admin.");
    }
    tx.create(ref, doc);
    recordWrite(1);
  });

  return doc;
}

export async function deleteAdminDoc(
  email: string
): Promise<{ uid: string | null }> {
  const db = getDb();
  return db.runTransaction(async (tx) => {
    const ref = adminRef(email);
    const snap = await tx.get(ref);
    recordRead(1);
    if (!snap.exists) {
      throw new AdminDbError(404, "NOT_FOUND", "Admin not found.");
    }
    const existing = snap.data()!;
    tx.delete(ref);
    recordWrite(1);
    return { uid: existing.uid ?? null };
  });
}

export async function releaseAllExpiredRaters(
  nowMs: number,
  reservationHours: number,
  batchSize = 50
): Promise<number> {
  let totalReleased = 0;
  for (let i = 0; i < 200; i++) {
    const released = await releaseExpiredRaters(nowMs, reservationHours, batchSize);
    totalReleased += released;
    if (released === 0) break;
  }
  return totalReleased;
}

export async function listRatersPage(params: {
  cursor?: string | null;
  status?: RaterStatus | null;
  limit?: number;
}): Promise<{
  items: RaterDoc[];
  next_cursor: string | null;
  has_more: boolean;
}> {
  const limit = params.limit ?? 50;
  let query: FirebaseFirestore.Query<RaterDoc> = ratersCollection();

  if (params.status) {
    query = query.where("status", "==", params.status);
  }
  query = query.orderBy("session_started_at", "desc");

  if (params.cursor) {
    const cursorSnap = await raterRef(params.cursor).get();
    recordRead(1);
    if (!cursorSnap.exists) {
      throw new AdminDbError(400, "INVALID_INPUT", "Invalid pagination cursor.");
    }
    query = query.startAfter(cursorSnap);
  }

  const snap = await query.limit(limit + 1).get();
  recordRead(Math.max(1, snap.size));

  const hasMore = snap.docs.length > limit;
  const pageDocs = hasMore ? snap.docs.slice(0, limit) : snap.docs;
  const items = pageDocs.map((d) => d.data());
  const nextCursor = hasMore && items.length > 0 ? items[items.length - 1]!.rater_id : null;

  return { items, next_cursor: nextCursor, has_more: hasMore };
}

export async function getRaterDetail(raterId: string): Promise<{
  rater: RaterDoc;
  responses: ResponseDoc[];
} | null> {
  const rater = await getRater(raterId);
  if (!rater) return null;
  const responses = await getResponsesForRater(raterId);
  return { rater, responses };
}

export async function flagRaterTest(raterId: string): Promise<string[]> {
  const db = getDb();
  return db.runTransaction(async (tx) => {
    const ref = raterRef(raterId);
    const snap = await tx.get(ref);
    recordRead(1);
    if (!snap.exists) {
      throw new AdminDbError(404, "NOT_FOUND", "Rater not found.");
    }
    const existing = snap.data()!;
    const nextFlags = Array.from(new Set([...(existing.flags ?? []), "test"]));
    tx.update(ref, { flags: FieldValue.arrayUnion("test") });
    recordWrite(1);
    return nextFlags;
  });
}

export interface ResponseWithId extends ResponseDoc {
  response_id: string;
}

export async function listResponsesPage(params: {
  cursor?: string | null;
  llmType?: LlmType | null;
  pageType?: 1 | 2 | null;
  attention?: boolean | null;
  limit?: number;
}): Promise<{
  items: ResponseWithId[];
  next_cursor: string | null;
  has_more: boolean;
}> {
  const limit = params.limit ?? 50;
  let query: FirebaseFirestore.Query<ResponseDoc> = responsesCollection();

  if (params.llmType) {
    query = query.where("llm_type", "==", params.llmType);
  }
  if (params.pageType !== undefined && params.pageType !== null) {
    query = query.where("page_type", "==", params.pageType);
  }
  if (params.attention !== undefined && params.attention !== null) {
    query = query.where("is_attention_check", "==", params.attention);
  }
  query = query.orderBy("submitted_at", "desc");

  if (params.cursor) {
    const cursorSnap = await responseRef(params.cursor).get();
    recordRead(1);
    if (!cursorSnap.exists) {
      throw new AdminDbError(400, "INVALID_INPUT", "Invalid pagination cursor.");
    }
    query = query.startAfter(cursorSnap);
  }

  const snap = await query.limit(limit + 1).get();
  recordRead(Math.max(1, snap.size));

  const hasMore = snap.docs.length > limit;
  const pageDocs = hasMore ? snap.docs.slice(0, limit) : snap.docs;
  const items = pageDocs.map((d) => ({
    response_id: d.id,
    ...d.data(),
  }));
  const nextCursor = hasMore && items.length > 0 ? items[items.length - 1]!.response_id : null;

  return { items, next_cursor: nextCursor, has_more: hasMore };
}

export interface AuditWithId extends AdminAuditDoc {
  audit_id: string;
}

export async function listAuditPage(params: {
  cursor?: string | null;
  limit?: number;
}): Promise<{
  items: AuditWithId[];
  next_cursor: string | null;
  has_more: boolean;
}> {
  const limit = params.limit ?? 50;
  let query: FirebaseFirestore.Query<AdminAuditDoc> = adminAuditCollection().orderBy(
    "at",
    "desc"
  );

  if (params.cursor) {
    const cursorSnap = await adminAuditCollection().doc(params.cursor).get();
    recordRead(1);
    if (!cursorSnap.exists) {
      throw new AdminDbError(400, "INVALID_INPUT", "Invalid pagination cursor.");
    }
    query = query.startAfter(cursorSnap);
  }

  const snap = await query.limit(limit + 1).get();
  recordRead(Math.max(1, snap.size));

  const hasMore = snap.docs.length > limit;
  const pageDocs = hasMore ? snap.docs.slice(0, limit) : snap.docs;
  const items = pageDocs.map((d) => ({
    audit_id: d.id,
    ...d.data(),
  }));
  const nextCursor = hasMore && items.length > 0 ? items[items.length - 1]!.audit_id : null;

  return { items, next_cursor: nextCursor, has_more: hasMore };
}

export async function setStudyOpen(
  studyOpen: boolean,
  nowMs: number
): Promise<StudyConfigDoc> {
  await studyConfigRef().update({
    study_open: studyOpen,
    updated_at: timestampFromMillis(nowMs),
  });
  recordWrite(1);
  return getStudyConfig();
}

export async function countInProgressRaters(): Promise<number> {
  const snap = await ratersCollection().where("status", "==", "in_progress").count().get();
  recordRead(1);
  return snap.data().count;
}

export async function fetchRatersForExport(
  status?: RaterStatus
): Promise<RaterDoc[]> {
  const query = status ? ratersCollection().where("status", "==", status) : ratersCollection();
  const snap = await query.get();
  recordRead(Math.max(1, snap.size));
  return snap.docs.map((d) => d.data());
}

export async function fetchAllResponsesForExport(): Promise<ResponseDoc[]> {
  const snap = await responsesCollection().get();
  recordRead(Math.max(1, snap.size));
  return snap.docs.map((d) => d.data());
}
