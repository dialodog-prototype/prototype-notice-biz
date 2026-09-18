# Business Rules

## General

- Feature code term: `notice`; Korean UI term: `공지사항`.
- State modules own mutable feature state. Services own validation and business rules. Storage modules own all `localStorage` access and stable storage keys.
- Do not duplicate the same persisted data across storage keys.
- Preserve validation, persistence, failure, empty, saved, and transient states. Exact visible copy describes user-facing state.

## Notice CRUD

- Web notice creation is the independent `공지사항 작성` screen. Use `notice-create.html` and `notice-detail.html?id={noticeId}` for the Web create/detail routes.
- Persist every notice in one collection. Use `status` values `draft`, `scheduled`, and `sent` to distinguish the temporary storage, scheduled sending, and sent notice views; do not use separate persisted collections by notice type.
- A notice supports up to three photos. Videos are not supported.
- `readAtByMemberId[membershipId]` is the sole read-status signal and stores each member's first read time; do not persist `readMemberIds`.
- Drafts, scheduled sending, readers, resend eligibility, and photo behavior must preserve their currently confirmed screen-specific policy.
- Introduce another term only where the product explicitly distinguishes it from `공지사항`; otherwise keep code, storage, and UI terminology consistent.

## Latest data and concurrent use

- Treat all persisted data CRUD as potentially concurrent across tabs or devices.
- Immediately before create, update, delete, resend, or another persisted mutation, read the latest stored data through the storage module. Do not rely only on in-memory screen state.
- Records that can be updated or deleted carry a comparable current-version value such as `updatedAt` or `revision`; the screen keeps the version it rendered.
- If the latest record or collection no longer matches the screen's rendered version, return the observable `stale` result instead of overwriting newer data.
- On `stale`, reload the latest data into feature state, rerender the active screen from that data, and show a clear message that the information changed elsewhere and was refreshed.
- In this static prototype, use `localStorage` rereads and same-origin `storage` events to reproduce external changes. The tab that writes must update itself directly because it does not receive its own `storage` event.
- Policy for preserving or discarding unsaved user input after `stale` must be explicit per mutation; do not invent it.

## Notice push notifications

- Persist push delivery records in the shared `prototype-notice-biz:notice-push-notifications` collection.
- A record stores the business sender, membership recipient, `notice` notification type, `initial` or `resend` delivery reason, title/body snapshots, notice route metadata, and sent/displayed/opened timestamps.
- A newly created delivery has `displayedAt: null` and `openedAt: null`. Only clicking its in-app push card in the general prototype may set `openedAt`.
- The push title is the notice `title`; the push body is the notice `content`.
- There is no recipient-selection control. Creating an immediately sent notice defaults to every member in `DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS` and creates one initial push record per membership; a missing or empty recipient list also resolves to the full member list.
- Draft and scheduled records do not create a push until they become sent.
- Resending to selected unread members creates a new push record per selected membership and keeps earlier delivery history.
