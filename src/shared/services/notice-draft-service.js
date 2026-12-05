export const NOTICE_DRAFT_TTL = 7 * 24 * 60 * 60 * 1000;

export function isNoticeDraftExpired(draft, now = Date.now()) {
  const savedAt = Date.parse(draft.savedAt);
  return !Number.isFinite(savedAt) || now >= savedAt + NOTICE_DRAFT_TTL;
}

export function upsertNoticeDraft(drafts, draft, id = "") {
  const existing = drafts.find((item) => item.id === id);
  const now = new Date().toISOString();
  const saved = {
    ...existing,
    id: id || crypto.randomUUID(),
    title: draft.title,
    content: draft.content,
    photos: (draft.photos || []).map((photo) => ({ ...photo })),
    status: "draft",
    createdAt: existing?.createdAt || draft.createdAt || now,
    savedAt: now,
  };
  return [saved, ...drafts.filter((item) => item.id !== saved.id && !isNoticeDraftExpired(item))];
}
