import { createElement as el } from "../../shared/utils/dom.js";
import { isNoticeResendBlocked } from "../../shared/services/notice-service.js";

export function createSelectAllReadersButton(notice, unreadMembers, state, render) {
  const eligibleIds = unreadMembers
    .filter((member) => !isNoticeResendBlocked(notice, member.id))
    .map((member) => member.id);
  const selectedIds = new Set(state.resendSelectedMemberIds);
  const allSelected = eligibleIds.length > 0 && eligibleIds.every((id) => selectedIds.has(id));
  const button = el("button", {
    type: "button",
    className: "button button--secondary notice-readers__select-all",
    text: allSelected ? "전체 해제" : "전체 선택",
    dataAction: "toggle-all-resend-members",
    disabled: !eligibleIds.length,
  });
  button.addEventListener("click", () => {
    state.resendSelectedMemberIds = allSelected ? [] : eligibleIds;
    state.resendMessage = "";
    render();
  });
  return button;
}
