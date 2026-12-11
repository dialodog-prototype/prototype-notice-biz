/*
 * Confirmed product policy: use current members at query time for reader groups
 * and rate totals; sort by guardian name, then membership creation time ascending.
 * Prototype scope: callers supply the existing fixture members. Live member
 * queries and member CRUD are intentionally omitted, not implemented here.
 * See ../../../docs/business-rules.md#member-readers-and-prototype-scope.
 */
export function getNoticeReaders(notice, members) {
  const ordered = [...members].sort((a, b) => a.name.localeCompare(b.name, "ko-KR") || Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return {
    read: ordered.filter((member) => Boolean(notice.readAtByMemberId?.[member.id])),
    unread: ordered.filter((member) => !notice.readAtByMemberId?.[member.id]),
  };
}

export function getNoticeReadRate(readers) {
  const count = readers.read.length + readers.unread.length;
  return count ? Math.round(readers.read.length / count * 100) : 0;
}
