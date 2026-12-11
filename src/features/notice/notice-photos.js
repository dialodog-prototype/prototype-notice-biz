import { readNoticePhoto, selectNoticePhotoFiles, NOTICE_PHOTO_SIZE_MESSAGE } from "../../shared/services/notice-photo-service.js";
import { scheduleToastDismiss } from "../../shared/components/toast.js";

function showPhotoToast(state, message, render) {
  clearTimeout(state.photoToastTimer);
  state.photoToastMessage = message;
  state.photoToastTimer = scheduleToastDismiss(() => {
    state.photoToastMessage = "";
    state.photoToastTimer = null;
    render();
  });
}

export async function attachNoticePhotos(state, files, render) {
  if (state.photoBusy || state.submitting || state.submissionComplete) return;
  const selected = selectNoticePhotoFiles([...files], state.draft.photos.length);
  const messages = [selected.validation, selected.oversized.length ? NOTICE_PHOTO_SIZE_MESSAGE : ""].filter(Boolean);
  if (messages.length) showPhotoToast(state, messages.join(" "), render);
  state.photoBusy = selected.files.length > 0;
  render();
  try {
    const photos = await Promise.all(selected.files.map(readNoticePhoto));
    state.draft.photos.push(...photos);
    if (photos.length) state.draftDirty = true;
  } catch (error) { showPhotoToast(state, [...messages, error.message].join(" "), render); }
  finally { state.photoBusy = false; render(); }
}
