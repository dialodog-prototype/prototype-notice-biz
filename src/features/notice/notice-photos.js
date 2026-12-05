import { readNoticePhoto, selectNoticePhotoFiles, NOTICE_PHOTO_SIZE_MESSAGE } from "../../shared/services/notice-photo-service.js";
import { scheduleToastDismiss } from "../../shared/components/toast.js";

export async function attachNoticePhotos(state, files, render) {
  if (state.photoBusy || state.submitting || state.submissionComplete) return;
  const selected = selectNoticePhotoFiles([...files], state.draft.photos.length);
  state.photoValidation = selected.validation;
  if (selected.oversized.length) {
    clearTimeout(state.photoToastTimer);
    state.photoToastMessage = NOTICE_PHOTO_SIZE_MESSAGE;
    state.photoToastTimer = scheduleToastDismiss(() => { state.photoToastMessage = ""; state.photoToastTimer = null; render(); });
  }
  state.photoBusy = selected.files.length > 0;
  render();
  try {
    const photos = await Promise.all(selected.files.map(readNoticePhoto));
    state.draft.photos.push(...photos);
    if (photos.length) state.draftDirty = true;
  } catch (error) { state.photoValidation = error.message; }
  finally { state.photoBusy = false; render(); }
}
