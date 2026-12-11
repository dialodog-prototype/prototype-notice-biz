# 비즈 공지사항 Web·App 검토 기준

현행 문서 기준은 [정책·기능 명세 저장소 `main` 커밋](https://github.com/1965kickcrab/dialodog-policy-and-feature-docs/tree/11aae99c5b8639759647c48294ca3e51e1adfa4c)이다. 해당 커밋의 정책·명세 인덱스와 공지 관련 용어를 확인했다. 비즈 공지사항 CRUD 전용 문서는 확인되지 않았다. 비즈 App 프로필에 있는 공지사항 링크만으로 운영 공지의 생성·관리 흐름이나 플랫폼별 조건을 확인할 수 없다. [비즈 App 프로필 명세](https://github.com/1965kickcrab/dialodog-policy-and-feature-docs/blob/11aae99c5b8639759647c48294ca3e51e1adfa4c/specs/biz/app/user/profile.md)

2026-12-02 작업 공간 검토의 세 동작 수정과 문서 보완을 사용자가 승인했다. 별도 스프린트 식별자는 제공되지 않았다. 공지사항의 기존 제품 요구와 프로토타입 범위는 [업무 규칙](business-rules.md), 화면과 진입 조건은 [화면 맵](ui-rules.md#existing-surface-map)을 따른다.

Web과 네이티브 App 기능명세는 플랫폼별로 작성한다. 아래의 화면 폭 변경, `?platform=` 지정, 플랫폼 간 입력 상태 유지 검증은 브라우저 프로토타입의 시연 동작을 기록한다. 제품의 화면 경로에는 각 플랫폼 안에서 확인된 화면 이동을 적는다.

| ID | 분류 | 현행 근거 및 이번 적용 범위 | 검증 |
| --- | --- | --- | --- |
| NOTICE-01 | 변경 | 현행 문서의 공통 알림 정책은 기록 생성, 발송, 읽음을 별개로 설명한다. 승인 범위는 재전송 기록 저장 실패 시 해당 시도의 발송 시각만 복구하고 다른 탭의 저장 내용과 재시도 상태를 보존하는 프로토타입 수정이다. [알림 기록의 채널과 상태](https://github.com/1965kickcrab/dialodog-policy-and-feature-docs/blob/11aae99c5b8639759647c48294ca3e51e1adfa4c/policies/common/notification/record-scope.md#채널과-상태) | 저장 실패를 주입해 외부 공지의 추가·삭제, 같은 공지의 제목 수정과 이후 발송 시각의 보존을 확인했다. Edge Web·App 열람 목록에서 선택 유지, 재시도 시 기록 1건 생성, 해당 회원의 재전송 제한을 확인했다. |
| NOTICE-02 | 변경 | 공지 검색의 저장소 갱신·IME 처리는 현행 문서에서 확인되지 않았다. 승인 범위는 Web·App에서 검색 입력, 포커스와 조합 중 문자열을 유지하면서 검색 결과를 갱신하는 프로토타입 수정이다. | Edge Web·App에서 한글 조합 중 같은 출처의 다른 문서가 저장 데이터를 변경해도 입력 요소와 포커스가 유지됐다. 조합 완료 후 본문 검색, 읽기 오류와 복구, 대소문자·공백 처리, 등록 상태 필터, 검색어 초기화, Web 페이지 초기화, 430px에서 431px로 변경 시 검색어와 포커스 유지를 확인했다. |
| NOTICE-03 | 변경 | 공지 관리 메뉴의 플랫폼 지정 방식은 현행 문서에서 확인되지 않았다. 승인 범위는 명시적으로 선택한 Web 플랫폼을 메뉴 링크가 이어받고, 공지 목록·보관함의 목적지를 DOM에 표시하는 프로토타입 수정이다. | Edge 390px에서 `?platform=web`로 진입해 공지 목록과 임시 보관함을 양방향으로 이동했다. 두 링크의 `data-target-screen`과 이동 후 단일 Web 루트를 확인했다. |
| NOTICE-04 | 현행 유지 | 공통 명세는 앱 푸시와 알림톡을 별도 발송 경로로 정의한다. 공지 등록 시 필수 앱 푸시 요청, 선택 알림톡 설정, 회원 범위와 회원별 재전송 조건은 [프로젝트 업무 규칙](business-rules.md#notice-push-notifications)을 따른다. 회원 범위는 기존 고정 데이터로 재현한다. 실회원 조회와 실제 발송·수신은 프로토타입 범위 밖이다. [공통 푸시 발송 명세](https://github.com/1965kickcrab/dialodog-policy-and-feature-docs/blob/11aae99c5b8639759647c48294ca3e51e1adfa4c/specs/common/notification/delivery.md#채널-구분) | 정책 테스트에서 알림톡 미선택 시에도 푸시 요청이 기록되고, 초기 푸시 기록 저장이 실패해도 공지가 남는 것을 확인했다. Edge Web·App에서 등록 확인창, 공지 저장 실패 후 같은 창의 재시도, 열람 목록 진입을 확인했다. |
| NOTICE-05 | 사용자 확정 정책 | 2026-12-04 사용자가 사진 한 장을 서버에서 최대 1MB로 압축해 저장·관리한다고 확정했다. 원본 첨부 한도 10MB와 압축 후 서버 저장 한도 1MB를 구분한다. [사진 저장 정책과 프로토타입 범위](business-rules.md#photo-storage-and-prototype-scope)를 따른다. | 정적 프로토타입은 원본 미리보기를 보관하며 서버 압축을 실행하지 않는다. 실제 압축 파일이 1MB 이하인지는 서버 통합 시 검증해야 한다. |

## 검증 실행

프로토타입은 `main`의 기준 커밋 `59ccc07ef83f2a66963a650a404425b872248c18`에 미커밋 작업을 포함한 상태에서 검증했다. `node --test tests/notice-policy.test.mjs`로 정책 테스트 13개가 통과했다. 로컬 HTTP 서버와 Edge에서 확인했으며, 프로젝트 루트에서 `python -m http.server 8000 --bind 127.0.0.1`을 실행하면 공지 목록을 [Web](http://127.0.0.1:8000/public/index.html?platform=web)과 [App](http://127.0.0.1:8000/public/index.html?platform=app)으로 각각 열 수 있다.
