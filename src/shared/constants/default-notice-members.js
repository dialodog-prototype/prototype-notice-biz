// prototype-member-tag-biz의 기본 예약 회원 데이터에서 일반 회원과 반려견명을 가져온 목록입니다.
const PET_NAMES_BY_MEMBER = {
  "강소민": ["보리"], "권도현": ["미르"], "김다인": ["까미"], "나준": ["달콩"],
  "문가연": ["하늘"], "박하나": ["체리"], "백서연": ["루이"], "송지원": ["나리"],
  "신유진": ["구름"], "양은우": ["서리"], "오서연": ["두부"], "윤지호": ["망고"],
  "이서준": ["코코"], "임태오": ["로또"], "장하린": ["모카"], "조은서": ["초롱"],
  "최유나": ["율이"], "한지수": ["초코"], "황민서": ["보나"],
};

export const DEFAULT_NOTICE_MEMBERS = [
  "강소민", "권도현", "김다인", "김민지", "나준", "남소라", "문가연", "박하나",
  "백서연", "서민호", "송지원", "신유진", "양은우", "오서연", "윤지호", "이서준",
  "임태오", "장하린", "정도윤", "조은서", "최유나", "한지수", "황민서",
].map((name, index) => ({ id: `default-member-${index + 1}`, name, petNames: PET_NAMES_BY_MEMBER[name] || [] }));

export const DEFAULT_NOTICE_BUSINESS = {
  id: "default-business-1",
  name: "T홍준 유치원",
};

export const DEFAULT_NOTICE_RECIPIENT_MEMBER_IDS = DEFAULT_NOTICE_MEMBERS.map((member) => member.id);
