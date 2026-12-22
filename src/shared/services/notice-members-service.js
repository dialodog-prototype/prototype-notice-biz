/*
 * Reader groups and rates use publication recipients still connected to the business.
 * Sort by guardian name, then membership creation time ascending.
 * Prototype scope: callers supply the existing fixture members. Live member
 * queries and member CRUD are intentionally omitted, not implemented here.
 * See ../../../docs/business-rules.md#member-readers-and-prototype-scope.
 */
export function getCurrentNoticeRecipients(notice, members) {
  const recipientIds = new Set(notice.recipientMemberIds);
  return members.filter(({ id }) => recipientIds.has(id));
}

export function getNoticeReaders(notice, members) {
  const ordered = getCurrentNoticeRecipients(notice, members)
    .sort((a, b) => a.name.localeCompare(b.name, "ko-KR") || Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return {
    read: ordered.filter((member) => Boolean(notice.readAtByMemberId?.[member.id])),
    unread: ordered.filter((member) => !notice.readAtByMemberId?.[member.id]),
  };
}

export function getNoticeReadRate(readers) {
  const count = readers.read.length + readers.unread.length;
  return count ? Math.round(readers.read.length / count * 100) : 0;
}
