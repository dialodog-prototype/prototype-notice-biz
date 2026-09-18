import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createAppNoticeScreen, createAppNoticeOverlays, createAppReportHome } from "../src/features/notice/app.js";
import { isNoticeDraftExpired, upsertNoticeDraft, NOTICE_DRAFT_TTL } from "../src/shared/services/notice-draft-service.js";
import { createNoticeState } from "../src/features/notice/notice-state.js";
import { loadNotices } from "../src/shared/storage/notice-storage.js";
import {
  createNoticePushNotifications,
  loadNoticePushNotifications,
  NOTICE_PUSH_STORAGE_KEY,
} from "../src/shared/storage/notice-push-storage.js";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.events = {}; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  append(...nodes) { this.children.push(...nodes); }
  addEventListener(event, handler) { this.events[event] = handler; }
  focus() {}
}
globalThis.document = { createElement: (tag) => new Element(tag), querySelector: () => null };
globalThis.crypto ??= webcrypto;
const memory = new Map();
globalThis.window = { localStorage: { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: (key) => memory.delete(key) }, location: { assign: (value) => { window.destination = value; } } };
const find = (node, key, value) => node.attrs?.[key] === value ? node : node.children?.map((child) => find(child, key, value)).find(Boolean);
const findAll = (node, key, value) => [
  ...(node.attrs?.[key] === value ? [node] : []),
  ...(node.children?.flatMap((child) => findAll(child, key, value)) || []),
];
const click = (node, action) => { const control = find(node, "data-action", action); assert.ok(control, action); control.events.click(); return control; };
const fixture = () => { memory.clear(); return createNoticeState(); };

test("all project JavaScript imports and HTML entrypoint assets resolve", () => {
  const walk = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(resolve(directory, entry.name)) : [resolve(directory, entry.name)]);
  for (const file of [...walk("src"), ...walk("public")]) {
    const source = readFileSync(file, "utf8");
    const references = file.endsWith(".js") ? [...source.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)] : file.endsWith(".html") ? [...source.matchAll(/(?:src|href)=["']([^"']+)["']/g)] : [];
    for (const match of references) if (match[1].startsWith(".")) assert.ok(existsSync(resolve(dirname(file), match[1])), `${file}: ${match[1]}`);
  }
});

test("legacy read member IDs are removed while read timestamps remain the single read signal", () => {
  memory.clear();
  memory.set("prototype-notice-biz:notices", JSON.stringify([{
    id: "notice-1",
    title: "notice",
    readMemberIds: ["default-member-1"],
    readAtByMemberId: { "default-member-1": "2026-09-18T00:00:00.000Z" },
  }]));
  const [notice] = loadNotices();
  assert.equal("readMemberIds" in notice, false);
  assert.equal(notice.readAtByMemberId["default-member-1"], "2026-09-18T00:00:00.000Z");
  assert.equal("readMemberIds" in JSON.parse(memory.get("prototype-notice-biz:notices"))[0], false);
});

test("notice push storage keeps sender, recipient, metadata, snapshots, and delivery history", () => {
  memory.clear();
  const record = {
    id: "notice-1",
    title: "공지 제목",
    content: "공지 내용",
    businessId: "default-business-1",
    businessName: "T홍준 유치원",
  };
  createNoticePushNotifications(record, ["default-member-1"], "initial", "2026-09-18T01:00:00.000Z");
  createNoticePushNotifications(record, ["default-member-1"], "initial", "2026-09-18T01:01:00.000Z");
  createNoticePushNotifications(record, ["default-member-1"], "resend", "2026-09-18T06:00:00.000Z");
  const pushes = loadNoticePushNotifications();
  assert.equal(pushes.length, 2);
  assert.equal(pushes[0].senderId, record.businessId);
  assert.equal(pushes[0].recipientId, "default-member-1");
  assert.equal(pushes[0].title, record.title);
  assert.equal(pushes[0].body, record.content);
  assert.equal(pushes[0].metadata.noticeId, record.id);
  assert.equal(pushes[0].displayedAt, null);
  assert.equal(pushes[0].openedAt, null);
  assert.equal(pushes[1].deliveryReason, "resend");
  assert.ok(memory.has(NOTICE_PUSH_STORAGE_KEY));
});

test("notice push defaults missing or empty recipients to every member", () => {
  const record = {
    id: "notice-all-members",
    title: "전체 공지",
    content: "전체 회원 대상",
    businessId: "default-business-1",
    businessName: "T홍준 유치원",
  };
  memory.clear();
  assert.equal(createNoticePushNotifications(record, []).length, 23);
  memory.clear();
  assert.equal(createNoticePushNotifications(record).length, 23);
});

test("publishing a resumed draft creates notice and removes the draft", () => {
  const state = fixture(); state.screen = "notice-create";
  state.draft = { title: "notice", content: "body", photos: [] };
  state.drafts = upsertNoticeDraft([], state.draft); state.editingDraftId = state.drafts[0].id;
  click(createAppNoticeScreen(state, () => {}), "submit-app-notice");
  assert.equal(state.notices.length, 1); assert.equal(state.drafts.length, 0);
  assert.equal(loadNoticePushNotifications().length, 23);
  assert.match(window.destination, /index.html/);
});

test("draft expires exactly at seven days and update keeps its ID", () => {
  const savedAt = new Date(1000).toISOString();
  assert.equal(isNoticeDraftExpired({ savedAt }, 1000 + NOTICE_DRAFT_TTL - 1), false);
  assert.equal(isNoticeDraftExpired({ savedAt }, 1000 + NOTICE_DRAFT_TTL), true);
  const draft = { title: "test", content: "", photos: [] };
  const first = upsertNoticeDraft([], draft);
  const updated = upsertNoticeDraft(first, { ...draft, title: "updated" }, first[0].id);
  assert.equal(updated.length, 1); assert.equal(updated[0].id, first[0].id);
});

test("navigation is home-only and App compose never exposes scheduling", () => {
  const state = fixture();
  const home = createAppNoticeScreen(state, () => {});
  assert.ok(find(home, "data-area", "appNavigation"));
  assert.equal(JSON.stringify(home).includes(".svg"), false);
  for (const route of ["notice-create", "notice-drafts", "notice-detail"]) {
    state.screen = route;
    const node = createAppNoticeScreen(state, () => {});
    assert.equal(find(node, "data-area", "appNavigation"), undefined);
    assert.equal(find(node, "data-field", "noticeSchedule"), undefined);
    assert.equal(node.attrs["data-platform"], "app");
  }
});

test("App compose hides the optional-content label and count, and limits content with a toast", () => {
  const state = fixture(); state.screen = "notice-create";
  const node = createAppNoticeScreen(state, () => {});
  const contentInput = find(node, "data-field", "noticeContent");
  assert.equal(find(node, "data-area", "noticeCharacterCount"), undefined);
  assert.equal(JSON.stringify(node).includes("내용 (선택)"), false);

  contentInput.value = "가".repeat(1001);
  contentInput.events.input();
  assert.equal(state.draft.content.length, 1000);
  assert.equal(find(node, "data-area", "noticeContentLimitToast").attrs["data-state"], "visible");
  assert.match(state.toastMessage, /1,000자/);
  clearTimeout(state.toastTimer);
});

test("date filter applies an exact day and resets", () => {
  const state = fixture();
  state.notices = [{ id: "a", title: "a", content: "", status: "sent", createdAt: "2026-09-16T12:00:00" }, { id: "b", title: "b", content: "", status: "sent", createdAt: "2026-09-15T12:00:00" }];
  let node = createAppNoticeScreen(state, () => {});
  const dateInput = find(node, "data-field", "noticeFilterDate");
  dateInput.value = "2026-09-16";
  dateInput.events.change();
  node = createAppNoticeScreen(state, () => {});
  assert.ok(find(node, "data-entity-id", "a")); assert.equal(find(node, "data-entity-id", "b"), undefined);
  click(node, "reset-notice-date-filter");
  node = createAppNoticeScreen(state, () => {});
  assert.ok(find(node, "data-entity-id", "b"));
});

test("draft selection, confirmation deletion and filled resume route", () => {
  const state = fixture(); state.screen = "notice-drafts";
  state.drafts = upsertNoticeDraft([], { title: "draft", content: "body", photos: [] });
  click(createAppNoticeScreen(state, () => {}), "open-notice-draft");
  assert.match(window.destination, /notice-create.html.*draftId=/);
  click(createAppNoticeScreen(state, () => {}), "select-notice-drafts");
  click(createAppNoticeScreen(state, () => {}), "toggle-notice-draft");
  assert.equal(state.selectedDraftIds.length, 1);
  click(createAppNoticeScreen(state, () => {}), "delete-selected-notice-drafts");
  assert.equal(state.drafts.length, 1);
  click(createAppNoticeOverlays(state, () => {})[0], "confirm-delete-notice-drafts");
  assert.equal(state.drafts.length, 0); assert.equal(state.modal, "");
});

test("draft save failure preserves draft list and prevents navigation", () => {
  const state = fixture(); state.screen = "notice-create"; state.composeMode = "draft"; state.draft.title = "draft";
  state.persistDrafts = () => { throw new Error("quota"); };
  click(createAppNoticeScreen(state, () => {}), "submit-app-notice");
  assert.equal(state.drafts.length, 0); assert.ok(state.storageError);
});

test("photo detail direct and gallery paths share viewer and return correctly", () => {
  const state = fixture(); state.screen = "notice-create";
  state.draft.photos = [{ name: "a", previewUrl: "data:image/png;base64,AA" }, { name: "b", previewUrl: "data:image/png;base64,BB" }];
  click(createAppNoticeScreen(state, () => {}), "open-notice-photo");
  assert.equal(createAppNoticeOverlays(state, () => {}).length, 1);
  click(createAppNoticeOverlays(state, () => {})[0], "close-notice-photo-detail");
  click(createAppNoticeScreen(state, () => {}), "open-notice-photo-all");
  click(createAppNoticeOverlays(state, () => {})[0], "open-notice-photo");
  const overlays = createAppNoticeOverlays(state, () => {});
  assert.equal(overlays.length, 2);
  assert.ok(find(overlays[1], "data-host-modal", "notice-photo-all"));
  click(overlays[1], "next-notice-photo"); assert.equal(state.photoIndex, 1);
  click(createAppNoticeOverlays(state, () => {})[1], "close-notice-photo-detail");
  assert.equal(state.modal, "notice-photo-all");
});

test("detail has separated title, no record pagination and a read-rate destination", () => {
  const state = fixture(); state.screen = "notice-detail"; state.selectedId = "a";
  state.notices = [{ id: "a", title: "notice", content: "body", photos: [], createdAt: new Date().toISOString() }];
  const node = createAppNoticeScreen(state, () => {});
  assert.equal(find(node, "data-area", "appHeader").children[1].textContent, "공지 상세");
  assert.ok(find(node, "data-area", "noticeTitle"));
  assert.equal(find(node, "data-area", "noticeDetailPagination"), undefined);
  click(node, "open-notice-readers");
  let overlay = createAppNoticeOverlays(state, () => {})[0];
  assert.match(overlay.children[0].className, /notice-app__bottomsheet/);
  assert.equal(find(overlay, "data-area", "noticeReaderMembers").attrs["data-state"], "unread");
  assert.equal(find(overlay, "data-action", "select-notice-unread").attrs["aria-selected"], "true");
  click(overlay, "select-notice-read");
  overlay = createAppNoticeOverlays(state, () => {})[0];
  assert.equal(find(overlay, "data-area", "noticeReaderMembers").attrs["data-state"], "read");
});

test("news selector opens from both home titles and routes to the requested home", () => {
  const state = fixture();
  click(createAppNoticeScreen(state, () => {}), "open-news-type-options");
  let overlay = createAppNoticeOverlays(state, () => {})[0];
  click(overlay, "select-report-home");
  assert.equal(window.destination, "report-home.html?platform=app");
  state.modal = "";
  click(createAppReportHome(state, () => {}), "open-news-type-options");
  overlay = createAppNoticeOverlays(state, () => {})[0];
  click(overlay, "select-notice-home");
  assert.equal(window.destination, "index.html?platform=app");
});

test("top-level news home and visual record states keep distinct semantic evidence", () => {
  const state = fixture();
  const reportHome = createAppReportHome(state, () => {});
  assert.equal(reportHome.attrs["data-screen"], "report-home");
  assert.equal(reportHome.attrs["data-parent-screen"], undefined);
  assert.equal(find(reportHome, "data-action", "app-navigation-일정"), undefined);

  state.notices = [{ id: "a", title: "notice", content: "", status: "sent", createdAt: new Date().toISOString(), photos: [{ name: "a", previewUrl: "data:image/png;base64,AA" }] }];
  const home = createAppNoticeScreen(state, () => {});
  assert.equal(find(home, "data-action", "open-detail").attrs["data-has-photo"], "true");
});

test("unread readers can select eligible members and recheck the latest resend time", () => {
  const state = fixture(); state.screen = "notice-detail"; state.selectedId = "a";
  const oldSentAt = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
  state.notices = [{ id: "a", title: "notice", content: "", photos: [], createdAt: oldSentAt, sentAtByMemberId: { "default-member-2": new Date().toISOString() } }];
  click(createAppNoticeScreen(state, () => {}), "open-notice-readers");
  let overlay = createAppNoticeOverlays(state, () => {})[0];
  const options = findAll(overlay, "data-action", "toggle-resend-member");
  assert.equal(options[0].disabled, false);
  assert.equal(options[1].disabled, true);
  options[0].events.click();
  assert.deepEqual(state.resendSelectedMemberIds, ["default-member-1"]);

  state.refreshNotices = () => {
    state.notices = [{ ...state.notices[0], sentAtByMemberId: { "default-member-1": new Date().toISOString() } }];
  };
  overlay = createAppNoticeOverlays(state, () => {})[0];
  click(overlay, "resend-notice");
  assert.equal(state.resendSelectedMemberIds.length, 0);
  assert.match(state.resendMessage, /최근 4시간/);
});

test("successful unread-member resend creates a new targeted push delivery", () => {
  const state = fixture(); state.screen = "notice-detail"; state.selectedId = "notice-1";
  state.notices = [{
    id: "notice-1", title: "공지 제목", content: "공지 내용", photos: [], status: "sent",
    businessId: "default-business-1", businessName: "T홍준 유치원",
    recipientMemberIds: ["default-member-1"], readAtByMemberId: {},
    createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
  }];
  state.persist();
  click(createAppNoticeScreen(state, () => {}), "open-notice-readers");
  let overlay = createAppNoticeOverlays(state, () => {})[0];
  findAll(overlay, "data-action", "toggle-resend-member")[0].events.click();
  overlay = createAppNoticeOverlays(state, () => {})[0];
  click(overlay, "resend-notice");
  const [push] = loadNoticePushNotifications();
  assert.equal(push.deliveryReason, "resend");
  assert.equal(push.recipientId, "default-member-1");
  assert.equal(push.title, "공지 제목");
  assert.equal(push.body, "공지 내용");
});
