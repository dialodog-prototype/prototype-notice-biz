export function readNoticePhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve({ name: file.name, previewUrl: reader.result }));
    reader.addEventListener("error", () => reject(new Error("사진을 불러오지 못했습니다. 다른 사진을 선택해 주세요.")));
    reader.addEventListener("abort", () => reject(new Error("사진 불러오기가 취소되었습니다.")));
    reader.readAsDataURL(file);
  });
}
