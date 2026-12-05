import { createElement as el } from "../../shared/utils/dom.js";

export function matchesNoticeSearch(notice, query) {
  const keyword = query.trim().toLocaleLowerCase("ko-KR");
  return !keyword || [notice.title, notice.content].some((value) => (value || "").toLocaleLowerCase("ko-KR").includes(keyword));
}

export function createNoticeSearch(state, render) {
  const input = el("input", { className: "field__control", type: "search", value: state.searchQuery, placeholder: "제목 또는 본문 검색", ariaLabel: "공지사항 검색", dataField: "noticeSearch" });
  const update = () => {
    state.searchQuery = input.value;
    state.currentPage = 1;
    render();
  };
  input.addEventListener("compositionstart", () => { state.searchComposing = true; });
  input.addEventListener("input", (event) => { if (!event.isComposing && !state.searchComposing) update(); });
  input.addEventListener("compositionend", () => {
    state.searchComposing = false;
    update();
  });
  return el("div", { className: "notice-search", role: "search", dataArea: "noticeSearch" }, [input]);
}
