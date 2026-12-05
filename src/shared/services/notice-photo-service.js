export const NOTICE_PHOTO_LIMIT = 5;
// Original upload limit. Production compresses each stored photo to at most 1MB.
// This prototype keeps original previews; see ../../../docs/business-rules.md#photo-storage-and-prototype-scope.
export const NOTICE_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const NOTICE_PHOTO_SIZE_MESSAGE = "사진은 한 장당 10MB까지 첨부할 수 있습니다. 10MB를 초과한 사진은 제외되었습니다.";

export function selectNoticePhotoFiles(files, currentCount) {
  const images = [...files].filter((file) => file.type.startsWith("image/"));
  const oversized = images.filter((file) => file.size > NOTICE_PHOTO_MAX_BYTES);
  const eligible = images.filter((file) => file.size <= NOTICE_PHOTO_MAX_BYTES);
  const remaining = Math.max(0, NOTICE_PHOTO_LIMIT - currentCount);
  const messages = [];
  if (images.length !== files.length) messages.push("사진만 첨부할 수 있습니다. 동영상은 지원하지 않습니다.");
  if (eligible.length > remaining) messages.push("사진은 최대 5장까지 첨부할 수 있습니다.");
  return { files: eligible.slice(0, remaining), oversized, validation: messages.join(" ") };
}

export function readNoticePhoto(file) {
  if (file.size > NOTICE_PHOTO_MAX_BYTES) return Promise.reject(new Error(NOTICE_PHOTO_SIZE_MESSAGE));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve({ name: file.name, size: file.size, previewUrl: reader.result }));
    reader.addEventListener("error", () => reject(new Error("사진을 불러오지 못했습니다. 다른 사진을 선택해 주세요.")));
    reader.addEventListener("abort", () => reject(new Error("사진 불러오기가 취소되었습니다.")));
    reader.readAsDataURL(file);
  });
}
