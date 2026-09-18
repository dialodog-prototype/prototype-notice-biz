import { createElement as el } from "../utils/dom.js";

export function createScheduleTimeForm({ options, selectedId, date, time, validation, onSelect, onDateInput, onTimeInput }) {
  const optionList = el("fieldset", { className: "schedule-time-form__list", dataArea: "noticeScheduleOptions" });
  optionList.append(el("legend", { text: "예약 시간" }));
  options.forEach((option) => {
    const radio = el("input", { type: "radio", name: "noticeScheduleTime", value: option.id, checked: option.id === selectedId, dataField: "noticeScheduleTime" });
    radio.addEventListener("change", () => onSelect(option.id));
    optionList.append(el("label", { className: "schedule-time-form__option", dataState: option.id === selectedId ? "selected" : "unselected" }, [
      el("span", { className: "schedule-time-form__option-text" }, [el("strong", { text: option.label }), el("span", { text: option.date })]), radio,
    ]));
  });
  if (selectedId !== "manual") return [optionList];
  const dateInput = el("input", { className: "field__control", type: "date", value: date, dataField: "noticeScheduleDate" });
  const timeInput = el("input", { className: "field__control", type: "time", value: time, dataField: "noticeScheduleClock" });
  dateInput.addEventListener("input", () => onDateInput(dateInput.value));
  timeInput.addEventListener("input", () => onTimeInput(timeInput.value));
  const manualField = el("section", { className: "schedule-time-form__manual field", dataArea: "noticeScheduleManual", dataState: validation ? "invalid" : "valid" }, [
    el("span", { className: "field__label", text: "예약 날짜 및 시간" }),
    el("div", { className: "schedule-time-form__manual-inputs" }, [dateInput, timeInput]),
    el("span", { className: "field__message", text: validation }),
  ]);
  return [optionList, manualField];
}
