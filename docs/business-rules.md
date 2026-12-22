# Business Rules

## General

- Feature code term: `notice`; Korean UI term: `공지사항`.
- Use `등록` for the user-facing publication operation; do not use `게시` in product copy.
- State modules own mutable feature state. Services own validation and business rules. Storage modules own all `localStorage` access and stable storage keys.
- Do not duplicate the same persisted data across storage keys.
- Preserve validation, persistence, failure, empty, saved, and transient states. Exact visible copy describes user-facing state.

## Notice CRUD

- Web notice creation is the independent `공지사항 등록` screen. Use `notice-create.html` and `notice-detail.html?id={noticeId}` for the Web create/detail routes.
- Web and App notice editing use the independent `공지사항 수정` screen at `notice-edit.html?id={noticeId}`. Prefill title, content, and photos. Selecting `완료` updates the same notice once and returns to its detail without sending another initial notification. Missing IDs or records show an error and disable saving. Cancel preserves the existing unsaved-change confirmation flow.
- Persist new notices in one collection using `draft` or `sent`. Display only registered notices and drafts in their respective lists. For older records without a status, treat a recorded send time as evidence of publication. Preserve records whose status cannot be determined.
- Notice scheduling was removed because about 90% of notices were sent immediately and demand for scheduled delivery was low.
- A draft requires non-whitespace title or content, or at least one photo. Disable empty-draft saving on Web and App. Untitled drafts display `제목 없음` only in lists; stored titles and compose inputs remain empty. Publication, including Web bulk publication, requires a trimmed title. Validate the entire bulk selection before changing any record; preserve drafts and selection on failure.
- In Web bulk publication, preserve the selection until the action checks current records. Report missing titles and deleted or expired drafts independently, and show both toasts together when both checks fail. Remove unavailable drafts from the selection and keep the remaining selections.
- Sort notice and draft lists by immutable `createdAt` descending. Resaving changes `savedAt` for seven-day retention, never creation order. Web detail previous/next uses the same ordered status-specific collection. Draft list entries open the populated compose screen directly.
- Treat drafts that were removed after their retention period the same as manually deleted drafts. Check the latest records before opening a published notice, editing it, resuming a draft, or returning to a notice on edit cancel. If the lookup fails, keep the current screen and entered values and show the lookup error there. If the target was deleted or the draft expired, show the deletion alert on the current screen with one confirmation button. On confirmation, return to the notice list or draft archive if the current record has also been deleted.
- Limit notice body input to 1,000 characters on Web and App.
- A notice supports up to five photos. Each original attachment may be at most 30MB (30 × 1024 × 1024 bytes); this is the upload-input limit, not the stored-photo size. Videos are not supported. Reject oversized files before reading them, show a toast, and continue attaching eligible files from the same selection up to the remaining capacity. Server storage follows the separate policy below.
- On Web and App, omit the photo-add control when five photos are attached; render it again after removal leaves fewer than five photos.
- On Web, accept files dropped onto the photo area through the same validation as the file picker. Allow users to move a loaded thumbnail onto another loaded thumbnail to change its position. Keep the current order when saving, registering, or editing, and append newly attached photos after the existing ones.
- Compose saves and publications share one in-flight request per page. Repeated activation reuses that request; successful completion remains locked until navigation, and failure unlocks retry while preserving input.
- Web and App notice lists search published notices by title or body as text is entered. Trim surrounding query whitespace and ignore letter case. An empty query restores all notices; no matches show a search-specific empty state. Web resets pagination when the query changes and paginates the matching collection. Preserve the query while refreshing the open notice list.
- Before publishing from the compose screen, show the centered `공지 등록` confirmation on Web and App with `닫기` and `등록`. Web retains the Alimtalk checkbox in this alert. App places the Alimtalk switch beneath the body on the create screen; the switch applies to registration. App confirmation has no notification input. Draft saving ignores publication options, and the edit screen does not show them.
- The optional Alimtalk choice defaults to enabled when no saved choice exists. Apply the saved choice on the next registration. App push is mandatory on publication regardless of the checkbox. Draft saves and edits do not send initial notifications. Publication succeeds when notice persistence succeeds; notification failures must not undo it.
- If the Alimtalk preference cannot be saved, apply the current selection to this registration without showing a separate message. Notice save failures still follow the registration error flow.
- App compose supports immediate registration and draft saving. Web draft bulk actions support immediate registration and deletion.
- `readAtByMemberId[membershipId]` is the sole read-status signal and stores each member's first read time; do not persist `readMemberIds`.
- Drafts, readers, resend eligibility, and photo behavior must preserve their currently confirmed screen-specific policy.
- Introduce another term only where the product explicitly distinguishes it from `공지사항`; otherwise keep code, storage, and UI terminology consistent.

## Browser prototype behavior

- The prototype preserves the search query during rerenders and platform switches without persisting it. Keep search refresh behavior within the active product when writing a feature spec.
- The prototype remembers the optional Alimtalk choice in the same browser across visits and shared Web/App branches and stores the choice on the notice as `alimtalkOnPublish`. This browser persistence does not establish how Web and native App share settings in the product.
- The prototype records delivery requests locally and does not call external messaging services.

## Photo storage and prototype scope

### Confirmed product requirements

- The server compresses each notice photo before storing and managing it. Each stored photo must be at most 1MB (1 × 1024 × 1024 bytes), measured from the compressed image file itself, not its original upload size or a Data URL string.
- The 1MB storage limit does not replace the 30MB original attachment limit. Do not reject an otherwise eligible original solely because it exceeds 1MB.
- Server integration must enforce the stored-file size limit on the compression result. The compression format, quality, resolution, and processing-failure handling are not implemented by this static prototype.

### Intentional prototype omissions

- This repository has no image-upload backend or server image processing. Server compression and actual managed image storage are outside its static notice-prototype scope.
- `readNoticePhoto` reads an eligible original as a Data URL for local preview and persistence. Its `size` field is the original file size, not a measured compressed storage size. The prototype's local persistence does not demonstrate the server's 1MB storage guarantee.
- Keep the confirmed server compression requirement in feature specifications. Do not add client compression, a simulated compression result, or a placeholder backend merely to claim this server requirement is implemented.

## Member readers and prototype scope

### Confirmed product requirements

- On Web and App, capture the IDs of memberships connected to the business at notice registration. Saving a draft does not capture its audience. Keep the registered audience when editing the notice.
- At query time, include only registered recipients whose memberships are still connected to the business. Exclude later additions, withdrawn members, and disconnected memberships from both reader groups, both counts, and the read-rate denominator.
- Sort both reader groups by guardian name in Korean alphabetical order, then membership creation time ascending for identical names. Use the member's first read time to determine read status.
- Production publication targets all current members. Before a production resend, recheck the registered audience, current membership, read status, and that member's own last send time.

### Intentional prototype omissions

- This prototype focuses on notice CRUD and its reader/resend interactions. Member CRUD, live member queries, and real external messaging integrations are outside scope; do not add them solely to demonstrate notices.
- Web and App use the existing `DEFAULT_NOTICE_MEMBERS` demonstration data. The prototype stores the registration audience in `recipientMemberIds` and filters it against the supplied fixtures. A legacy record without an audience yields an empty reader list and a 0% read rate. The fixtures do not establish current production membership or successful delivery by an external service.
- `getNoticeReaders(notice, members)` accepts the supplied member collection so the data source can be replaced during service integration. This pure grouping/sorting logic is implemented; the live query is intentionally omitted.
- Existing fixtures have distinct guardian names and no membership creation timestamps. Do not invent registration dates. Tests supply members with matching names and real test timestamps to verify the confirmed secondary ordering; the fixture UI does not demonstrate that branch.
- Keep these confirmed requirements in feature specifications. Record the missing live integration as an intentional prototype limitation, not an unresolved product decision or a removed feature. See the owning source comments in `notice-members-service.js` and `default-notice-members.js`.

## Latest data and concurrent use

- Treat all persisted data CRUD as potentially concurrent across tabs or devices.
- Immediately before create, update, delete, resend, or another persisted mutation, read the latest stored data through the storage module. Do not rely only on in-memory screen state.
- The last successful write wins for the same notice or draft. Do not reject a save because another tab changed the record.
- Merge only locally changed or deleted records into the latest collection; preserve unrelated external additions, updates, and deletions. A later save can restore a record deleted elsewhere.
- Stamp changed records with `updatedAt`. Refresh non-editing screens on same-origin storage events; preserve in-progress form values until the user saves or cancels.
- In this static prototype, use `localStorage` rereads and same-origin `storage` events to reproduce external changes. The tab that writes must update itself directly because it does not receive its own `storage` event.
- Failed saves keep input and selections available for retry. Notice publication must remain saved when notification persistence fails. For an uncertain write, query persisted results before retrying; keep stable notice IDs and resend attempt timestamps to prevent duplicate operations. Resend persistence failures preserve retry state.
- Keep the registration confirmation dialog available during submission and after a failed save. Keep its controls enabled and reuse the in-flight submission when registration is selected again. Show save errors as toasts. In a server-backed flow, route an expired response deadline through the same failure flow and verify the save result before retrying a write whose outcome is uncertain.
- Show storage-capacity guidance only for `QuotaExceededError`; distinguish blocked storage, unreadable data, and other failures. The previous generic save-failure message alone is not evidence of a quota error.

## Notice push notifications

- Persist push delivery records in the shared `prototype-notice-biz:notice-push-notifications` collection.
- A record stores the business sender, membership recipient, `notice` notification type, `initial` or `resend` delivery reason, title/body snapshots, notice route metadata, and sent/displayed/opened timestamps.
- A newly created delivery has `displayedAt: null` and `openedAt: null`. Only clicking its in-app push card in the general prototype may set `openedAt`.
- The push title is the notice `title`; the push body is the notice `content`.
- There is no recipient-selection control on publication. Always request initial app push for all current members; the optional Alimtalk setting cannot suppress it. Draft saves create no push deliveries.
- Confirm resends in the notice notification form. App push is required. The optional Alimtalk checkbox uses the same saved preference as publication. Resend only to the selected current members who still have not read the notice and whose resend restriction has expired. The prototype stores the Alimtalk request choice in each resend record. Skip members who are no longer eligible. Create one push record per actual recipient, preserve earlier delivery history, and show the latest read and resend states after the attempt.
- Web and App block resending to unread members while 24 hours or less have elapsed since that member's own last send. Missing member send time means immediately eligible; never fall back to notice creation, notice send time, or another member. Recheck eligibility against the latest notice and current membership before resending.
- All staff share one account and the same permissions; do not introduce staff-specific authorization differences.
