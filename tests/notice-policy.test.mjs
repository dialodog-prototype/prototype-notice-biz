import test from "node:test";
import assert from "node:assert/strict";
import { hasNoticeDraftValues, isNoticeResendBlocked, sortNoticesByCreation } from "../src/shared/services/notice-service.js";
import { getBulkDraftPublishErrors, upsertNoticeDraft, isNoticeDraftExpired } from "../src/shared/services/notice-draft-service.js";
import { createNoticeState } from "../src/features/notice/notice-state.js";
import { saveNoticeDraftOnce, publishNoticeOnce } from "../src/features/notice/notice-compose.js";
import { NOTICE_STORAGE_KEY, loadNotices, saveNotices } from "../src/shared/storage/notice-storage.js";
import { NOTICE_PUSH_STORAGE_KEY, saveNoticePushDeliveries } from "../src/shared/storage/notice-push-storage.js";
import { selectNoticePhotoFiles, NOTICE_PHOTO_MAX_BYTES } from "../src/shared/services/notice-photo-service.js";
import { getNoticeReaders, getNoticeReadRate } from "../src/shared/services/notice-members-service.js";
import { matchesNoticeSearch } from "../src/features/notice/notice-search.js";
import { canOpenNotice, DELETED_NOTICE_ALERT } from "../src/features/notice/notice-entry.js";

const values = new Map();
let failWrite = null;
globalThis.window = {
  localStorage: {
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) { if (failWrite) failWrite(key, value); values.set(key, value); },
    removeItem: (key) => values.delete(key),
  },
};
const stored = (key) => JSON.parse(values.get(key) || "[]");
const reset = () => { values.clear(); failWrite = null; };
const record = (id, extra = {}) => ({ id, title: "Notice", content: "", photos: [], status: "sent", createdAt: "2026-11-25T00:00:00.000Z", ...extra });

test("bulk draft publication reports missing titles and missing or expired drafts independently", () => {
  reset();
  const untitled = record("untitled", { title: "  ", status: "draft", savedAt: new Date().toISOString() });
  const expired = record("expired", { status: "draft", savedAt: "2020-01-01T00:00:00.000Z" });
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([untitled, expired]));
  const available = loadNotices({ strict: true });
  const selected = (ids) => ids.map((id) => available.find((draft) => draft.id === id));

  assert.deepEqual(getBulkDraftPublishErrors(selected(["untitled"])), ["제목을 입력해 주세요."]);
  assert.deepEqual(getBulkDraftPublishErrors(selected(["deleted", "expired"])), ["삭제된 공지입니다"]);
  assert.deepEqual(getBulkDraftPublishErrors(selected(["untitled", "expired"])), ["제목을 입력해 주세요.", "삭제된 공지입니다"]);
  assert.deepEqual(getBulkDraftPublishErrors([{ title: "공지 제목" }]), []);
});

test("opening a notice checks current storage and keeps the current screen when the target disappeared", () => {
  reset();
  const published = record("published");
  const expired = record("expired", { status: "draft", savedAt: "2020-01-01T00:00:00.000Z" });
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([published]));
  const state = createNoticeState();
  state.screen = "notice-detail";
  state.selectedId = published.id;
  let renders = 0;
  const render = () => { renders += 1; };

  assert.equal(canOpenNotice(state, render, published.id, "sent"), true);
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([expired]));
  assert.equal(canOpenNotice(state, render, published.id, "sent"), false);
  assert.equal(canOpenNotice(state, render, expired.id, "draft"), false);
  assert.equal(state.modal, DELETED_NOTICE_ALERT);
  assert.equal(state.screen, "notice-detail");
  assert.equal(state.selected().id, published.id);
  assert.equal(renders, 2);

  state.modal = "";
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([published]));
  assert.equal(canOpenNotice(state, render, published.id, "draft"), false);
  assert.equal(state.modal, "");
  assert.equal(state.storageError, "알 수 없는 오류가 발생했습니다. 다시 시도해 주세요.");

  values.set(NOTICE_STORAGE_KEY, "{");
  assert.equal(canOpenNotice(state, render, published.id, "sent"), false);
  assert.equal(state.modal, "");
  assert.equal(state.storageError, "알 수 없는 오류가 발생했습니다. 다시 시도해 주세요.");
});

test("notice search matches title or body literally and ignores query whitespace and case", () => {
  const notice = record("search", { title: "운영 안내 Notice", content: "내일 휴무입니다. [일정]" });
  for (const query of ["운영", "휴무", " NOTICE ", "[일정]", "  "]) assert.equal(matchesNoticeSearch(notice, query), true);
  for (const query of ["missing", "운영휴무", ".*"]) assert.equal(matchesNoticeSearch(notice, query), false);
  assert.equal(matchesNoticeSearch({}, "휴무"), false);
});

test("empty drafts reject whitespace while content and photo-only drafts save", async () => {
  reset();
  assert.equal(hasNoticeDraftValues({ title: " ", content: "\n", photos: [] }), false);
  const state = createNoticeState();
  assert.equal(await saveNoticeDraftOnce(state, () => {}, () => {}), false);
  state.draft.content = "Body without a title";
  assert.equal(await saveNoticeDraftOnce(state, () => {}, () => {}), true);
  assert.equal(stored(NOTICE_STORAGE_KEY)[0].title, "");
  assert.equal(hasNoticeDraftValues({ title: "", content: "", photos: [{}] }), true);
});

test("draft resaves retain creation time while retention uses the last save", () => {
  const original = record("draft", { status: "draft", createdAt: "2026-01-01T00:00:00Z", savedAt: new Date().toISOString() });
  const saved = upsertNoticeDraft([original], { title: "", content: "Changed", photos: [] }, original.id)[0];
  assert.equal(saved.createdAt, original.createdAt);
  assert.equal(isNoticeDraftExpired(saved), false);
  assert.equal(sortNoticesByCreation([original, record("new")])[0].id, "new");
});

test("cooldown uses only each member's send time and includes exactly 24 hours", () => {
  const now = Date.now();
  const notice = record("notice", { sentAt: new Date(now).toISOString(), sentAtByMemberId: {
    exact: new Date(now - 86400000).toISOString(),
    older: new Date(now - 86400001).toISOString(),
  } });
  assert.equal(isNoticeResendBlocked(notice, "missing", now), false);
  assert.equal(isNoticeResendBlocked(notice, "exact", now), true);
  assert.equal(isNoticeResendBlocked(notice, "older", now), false);
});

test("resend skips members who read, entered cooldown, or left after selection", () => {
  reset();
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([record("notice")]));
  const state = createNoticeState();
  state.resendSelectedMemberIds = ["read", "blocked", "left", "eligible", "new"];
  const recentlySent = new Date().toISOString();
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([record("notice", {
    recipientMemberIds: ["read", "blocked", "left", "eligible"],
    readAtByMemberId: { read: recentlySent }, sentAtByMemberId: { blocked: recentlySent },
  })]));
  const members = ["read", "blocked", "eligible", "new"].map((id) => ({ id }));

  state.resendToSelectedMembers("notice", members, { alimtalkRequested: true });

  assert.deepEqual(stored(NOTICE_PUSH_STORAGE_KEY).map((push) => push.recipientId), ["eligible"]);
  assert.equal(stored(NOTICE_PUSH_STORAGE_KEY)[0].metadata.alimtalkRequested, true);
  assert.equal(state.notices[0].sentAtByMemberId.blocked, recentlySent);
  assert.equal(state.notices[0].readAtByMemberId.read, recentlySent);
  assert.equal(state.resendMessage, "");
  assert.deepEqual(state.resendSelectedMemberIds, []);

  state.resendSelectedMemberIds = ["read", "blocked", "left"];
  state.resendToSelectedMembers("notice", members);
  assert.equal(stored(NOTICE_PUSH_STORAGE_KEY).length, 1);
  assert.equal(state.resendMessage, "재전송할 수 있는 회원이 없습니다.");
  assert.deepEqual(state.resendSelectedMemberIds, []);
});

test("reader ordering and rate use publication recipients still connected", () => {
  const members = [
    { id: "late", name: "김보호", createdAt: "2026-02-01T00:00:00Z" },
    { id: "first", name: "강보호", createdAt: "2026-03-01T00:00:00Z" },
    { id: "early", name: "김보호", createdAt: "2026-01-01T00:00:00Z" },
    { id: "new", name: "박보호" },
  ];
  const readers = getNoticeReaders({
    recipientMemberIds: ["late", "first", "early", "departed", "disconnected"],
    readAtByMemberId: { departed: "2026-11-01", first: "2026-11-02", early: null },
  }, members);
  assert.deepEqual(readers.read.map((member) => member.id), ["first"]);
  assert.deepEqual(readers.unread.map((member) => member.id), ["early", "late"]);
  assert.equal(getNoticeReadRate(readers), 33);
  assert.deepEqual(getNoticeReaders({}, members), { read: [], unread: [] });
  assert.equal(getNoticeReadRate(getNoticeReaders({ recipientMemberIds: ["departed"] }, members)), 0);
});

test("publication always requests push and preserves the Alimtalk selection", async () => {
  reset();
  const state = createNoticeState();
  state.draft.title = "Publish once";
  state.notifyOnPublish = false;
  const first = publishNoticeOnce(state, () => {}, () => {});
  const repeated = publishNoticeOnce(state, () => {}, () => {});
  assert.equal(first, repeated);
  assert.equal(await first, true);
  assert.equal(stored(NOTICE_STORAGE_KEY).length, 1);
  assert.equal(stored(NOTICE_STORAGE_KEY)[0].alimtalkOnPublish, false);
  const recipientIds = stored(NOTICE_PUSH_STORAGE_KEY).map(({ recipientId }) => recipientId);
  assert.ok(recipientIds.length > 0);
  assert.deepEqual(stored(NOTICE_STORAGE_KEY)[0].recipientMemberIds, recipientIds);
});

test("registering a draft replaces its stale audience with publication recipients", async () => {
  reset();
  const savedAt = new Date().toISOString();
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([record("draft", {
    status: "draft", savedAt, recipientMemberIds: ["former-recipient"],
  })]));
  const state = createNoticeState();
  state.editingDraftId = "draft";
  state.draft.title = "Register draft";

  assert.equal(await publishNoticeOnce(state, () => {}, () => {}), true);
  const [notice] = stored(NOTICE_STORAGE_KEY);
  const recipientIds = stored(NOTICE_PUSH_STORAGE_KEY).map(({ recipientId }) => recipientId);
  assert.equal(notice.id, "draft");
  assert.equal(notice.status, "sent");
  assert.ok(recipientIds.length > 0);
  assert.ok(!recipientIds.includes("former-recipient"));
  assert.deepEqual(notice.recipientMemberIds, recipientIds);
});

test("push storage failure cannot undo a successful notice publication", async () => {
  reset();
  failWrite = (key) => { if (key === NOTICE_PUSH_STORAGE_KEY) throw new DOMException("Full", "QuotaExceededError"); };
  const state = createNoticeState();
  state.draft.title = "Stored despite push failure";
  assert.equal(await publishNoticeOnce(state, () => {}, () => {}), true);
  assert.equal(stored(NOTICE_STORAGE_KEY).length, 1);
});

test("notice save failure keeps input, retries with the same ID, and saves once", async () => {
  reset();
  failWrite = () => { throw new DOMException("Blocked", "SecurityError"); };
  const state = createNoticeState();
  state.draft.title = "Keep input";
  assert.equal(await publishNoticeOnce(state, () => {}, () => {}), false);
  const attemptedId = state.publicationNoticeId;
  assert.equal(state.draft.title, "Keep input");
  failWrite = null;
  assert.equal(await publishNoticeOnce(state, () => {}, () => {}), true);
  assert.equal(stored(NOTICE_STORAGE_KEY)[0].id, attemptedId);
  assert.equal(stored(NOTICE_STORAGE_KEY).length, 1);
});

test("uncertain completed writes are queried before another publication", async () => {
  reset();
  failWrite = (key, value) => { values.set(key, value); throw new Error("Response lost after write"); };
  const state = createNoticeState();
  state.draft.title = "Uncertain result";
  assert.equal(await publishNoticeOnce(state, () => {}, () => {}), true);
  assert.equal(stored(NOTICE_STORAGE_KEY).length, 1);
});

test("latest-data merges preserve external updates, additions and deletions", () => {
  reset();
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([record("a"), record("b"), record("deleted")]));
  const baseline = loadNotices({ strict: true });
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([record("a"), record("b", { title: "External" }), record("new")]));
  const result = saveNotices(baseline.map((item) => item.id === "a" ? { ...item, title: "Local" } : item), baseline);
  assert.equal(result.find((item) => item.id === "a").title, "Local");
  assert.equal(result.find((item) => item.id === "b").title, "External");
  assert.equal(result.some((item) => item.id === "new"), true);
  assert.equal(result.some((item) => item.id === "deleted"), false);
});

test("initial push and retries of the same resend do not create duplicates", () => {
  reset();
  const notice = record("notice", { notifyOnPublish: false });
  const initial = { notice, recipientIds: ["one", "two"], sentAt: "2026-11-25T00:00:00Z" };
  saveNoticePushDeliveries([initial]);
  saveNoticePushDeliveries([initial]);
  const resend = { ...initial, deliveryReason: "resend", sentAt: "2026-11-26T01:00:00Z" };
  saveNoticePushDeliveries([resend]);
  saveNoticePushDeliveries([resend]);
  assert.equal(stored(NOTICE_PUSH_STORAGE_KEY).length, 4);
});

test("failed resend restores only its own timestamps and can be retried once", () => {
  reset();
  const past = "2026-11-25T00:00:00Z";
  const attemptedAt = "2026-11-26T01:00:00Z";
  const later = "2026-11-26T02:00:00Z";
  values.set(NOTICE_STORAGE_KEY, JSON.stringify([
    record("notice", { sentAtByMemberId: { one: past, two: past } }),
    record("deleted"),
  ]));
  const baseline = loadNotices({ strict: true });
  const attempt = {
    ...baseline[0],
    sentAtByMemberId: { one: attemptedAt, two: attemptedAt, three: attemptedAt },
  };
  const delivery = { notice: attempt, recipientIds: ["one", "two", "three"], deliveryReason: "resend", sentAt: attemptedAt };
  failWrite = (key) => {
    if (key !== NOTICE_PUSH_STORAGE_KEY) return;
    const [saved] = stored(NOTICE_STORAGE_KEY);
    saved.title = "Edited in another tab";
    saved.updatedAt = later;
    saved.sentAtByMemberId.two = later;
    values.set(NOTICE_STORAGE_KEY, JSON.stringify([saved, record("added")]));
    throw new DOMException("Full", "QuotaExceededError");
  };
  assert.throws(() => saveNotices([attempt, baseline[1]], baseline, [delivery]), { name: "QuotaExceededError" });
  const restored = loadNotices({ strict: true });
  assert.deepEqual(restored.map((notice) => notice.id), ["notice", "added"]);
  assert.equal(restored[0].title, "Edited in another tab");
  assert.equal(restored[0].updatedAt, later);
  assert.deepEqual(restored[0].sentAtByMemberId, { one: past, two: later });
  assert.deepEqual(stored(NOTICE_PUSH_STORAGE_KEY), []);

  failWrite = null;
  const retried = { ...restored[0], sentAtByMemberId: { ...restored[0].sentAtByMemberId, one: attemptedAt } };
  const retry = { ...delivery, notice: retried, recipientIds: ["one"] };
  const saved = saveNotices([retried, restored[1]], restored, [retry]);
  saveNotices(saved, saved, [retry]);
  assert.deepEqual(stored(NOTICE_STORAGE_KEY)[0].sentAtByMemberId, { one: attemptedAt, two: later });
  assert.equal(stored(NOTICE_PUSH_STORAGE_KEY).length, 1);
});

test("mixed photo selections allow 30MB but reject one byte over and preserve batch order", () => {
  assert.equal(NOTICE_PHOTO_MAX_BYTES, 30 * 1024 * 1024);
  const photo = (name, size) => ({ name, type: "image/png", size });
  const result = selectNoticePhotoFiles([photo("oversized", NOTICE_PHOTO_MAX_BYTES + 1), photo("boundary", NOTICE_PHOTO_MAX_BYTES), photo("small", 5)], 3);
  assert.deepEqual(result.files.map((file) => file.name), ["boundary", "small"]);
  assert.equal(result.oversized.length, 1);
  assert.equal(selectNoticePhotoFiles([photo("sixth", 1)], 5).files.length, 0);
});
